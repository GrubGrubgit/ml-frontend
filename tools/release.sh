#!/bin/sh
# tools/release.sh — ONE-command ML frontend release (NES make-www pattern).
# Usage: sh tools/release.sh <version> "<one-line note>"
# Flow: guard -> build -> gate(device bytes) -> stamp -> make-www ->
#   commit+tag -> push main+tag -> poll CI green ->
#   verify Pages wasm == APK wasm -> manifest + ledger + announce.
# Fail-fast at every step (set -e). No manual sub-steps, ever.
# LEDGER rule: this script owns ALL release commits/pushes/tags.
set -e
REAL_HOME=/data/data/com.termux/files/home
export HOME=$REAL_HOME
REPO=$(cd "$(dirname "$0")/.." && pwd)
cd "$REPO"
VER=${1:?usage: sh tools/release.sh '<version>' '"<note>"'}
NOTE=${2:?usage: sh tools/release.sh '<version>' '"<note>"'}
echo "$VER" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "release: bad version '$VER'"; exit 1; }
git rev-parse --git-dir >/dev/null 2>&1 || { echo "release: not a git repo"; exit 1; }
git tag --list "v$VER" | grep -q . && { echo "release: tag v$VER already exists"; exit 1; }

echo "### [release $VER] guard"
sh tools/guard.sh

echo "### [release $VER] build both wasms"
ML_SMOKE=0 sh tools/build_spike.sh
sh tools/build_gx.sh
DEV_WASM_SHA=$(sha256sum build/ml_spike.wasm | cut -d' ' -f1)
echo "device wasm: $DEV_WASM_SHA"

echo "### [release $VER] gate (device bytes, behavioral)"
sh tools/gate.sh

echo "### [release $VER] stamp version anchors"
python3 - "$VER" <<'PYEOF'
import sys, re, pathlib
ver = sys.argv[1]
def sub1(path, pat, repl):
    p = pathlib.Path(path)
    t = p.read_text()
    t2, n = re.subn(pat, repl, t, count=1)
    assert n == 1, "anchor count %d in %s for %s" % (n, path, pat)
    p.write_text(t2)
sub1("index.html", r'(<span id="verEl">)v[^<]*(</span>)', r'\g<1>v' + ver + r'\g<2>')
sub1("index.html", r'ml-frontend v[^ ]* \(recomp\+gx\)', 'ml-frontend v' + ver + ' (recomp+gx)')
sub1("src/app.js", r'var APP_VERSION = "[^"]*";', 'var APP_VERSION = "' + ver + '";')
pathlib.Path("VERSION").write_text(ver + "\n")
print("stamp OK " + ver)
PYEOF

echo "### [release $VER] make-www"
python3 tools/packaging/make-www.py --version "$VER" | tail -4

echo "### [release $VER] commit+tag"
git add -A
git status --short
git commit -m "v$VER: $NOTE" || { echo "release: nothing to commit"; exit 1; }
git tag "v$VER" || { echo "release: tag failed"; exit 1; }
COMMIT_FULL=$(git rev-parse HEAD)
COMMIT=$(git rev-parse --short HEAD)
echo "committed $COMMIT tagged v$VER"

echo "### [release $VER] push main+tag"
git push origin main
git push origin "tag v$VER"

echo "### [release $VER] poll CI (Pages + APK) to green"
END_AT=$(($(date +%s) + 1500))
PAGES_OK=""; APK_OK=""
while [ "$(date +%s)" -lt "$END_AT" ]; do
  LIST=$(gh run list --limit 12 --json databaseId,name,event,headBranch,headSha,status,conclusion 2>/dev/null) || LIST=""
  if [ -n "$LIST" ]; then
    PSTAT=$(echo "$LIST" | python3 -c "
import json,sys
runs=json.load(sys.stdin)
for r in runs:
  if r['name']=='Build and deploy to Pages' and r['headSha']=='$COMMIT_FULL':
    print(r['status']+'/'+str(r['conclusion'])); break
")
    ASTAT=$(echo "$LIST" | python3 -c "
import json,sys
runs=json.load(sys.stdin)
for r in runs:
  if r['name']=='Build release APK and attach' and r['headBranch']=='v$VER':
    print(r['status']+'/'+str(r['conclusion'])); break
")
    [ -z "$PAGES_OK" ] && case "$PSTAT" in completed/success) PAGES_OK=1; echo "Pages GREEN";; completed/*) echo "release: Pages run $PSTAT"; exit 1;; esac
    [ -z "$APK_OK" ] && case "$ASTAT" in completed/success) APK_OK=1; echo "APK GREEN";; completed/*) echo "release: APK run $ASTAT"; exit 1;; esac
    [ -n "$PAGES_OK$APK_OK" ] && [ -n "$PAGES_OK" ] && [ -n "$APK_OK" ] && break
  fi
  sleep 30
done
[ -n "$PAGES_OK" ] || { echo "release: Pages CI did not go green in time"; exit 1; }
[ -n "$APK_OK" ] || { echo "release: APK CI did not go green in time"; exit 1; }

echo "### [release $VER] cross-surface byte check (Pages wasm == APK wasm)"
RELD="work/rel-$VER"
mkdir -p "$RELD"
gh release download "v$VER" -D "$RELD" --clobber
APK=$(ls "$RELD"/*.apk | head -n 1)
APK_WASM_SHA=$(unzip -p "$APK" assets/www/build/ml_spike.wasm | sha256sum | cut -d' ' -f1)
APK_SHA=$(sha256sum "$APK" | cut -d' ' -f1)
PAGES_BASE="https://grubgrubgit.github.io/ml-frontend"
curl -sL --max-time 120 "$PAGES_BASE/build/ml_spike.wasm" -o "$RELD/pages_wasm.bin"
PAGES_WASM_SHA=$(sha256sum "$RELD/pages_wasm.bin" | cut -d' ' -f1)
PAGES_WASM_SIZE=$(stat -c%s "$RELD/pages_wasm.bin")
curl -sL --max-time 60 "$PAGES_BASE/PACKAGING.json" -o "$RELD/pages_packaging.json"
echo "device wasm: $DEV_WASM_SHA (dev/gate bytes; toolchain differs from CI by design)"
echo "pages  wasm: $PAGES_WASM_SHA ($PAGES_WASM_SIZE B)"
echo "apk    wasm: $APK_WASM_SHA"
echo "apk    file: $APK_SHA"
[ "$PAGES_WASM_SHA" = "$APK_WASM_SHA" ] || { echo "release: SURFACE DIVERGENCE Pages!=APK - refusing to announce"; exit 1; }
echo "cross-surface wasm IDENTICAL (Pages == APK)"

echo "### [release $VER] manifest + ledger"
python3 - "$VER" "$NOTE" "$COMMIT" "$PAGES_WASM_SHA" "$PAGES_WASM_SIZE" "$APK_SHA" <<'PYEOF'
import sys, json, time, pathlib
ver, note, commit, wsha, wsize, asha = sys.argv[1:7]
m = {"version": ver, "git": commit, "tag": "v" + ver, "note": note,
     "ci_wasm_sha256": wsha, "ci_wasm_size": int(wsize), "apk_sha256": asha,
     "pages_base": "https://grubgrubgit.github.io/ml-frontend",
     "device_wasm_sha256": "TOOLCHAIN-DIFFERS-FROM-CI-BY-DESIGN",
     "date": time.strftime("%Y-%m-%d")}
pathlib.Path("work/rel-%s" % ver).mkdir(exist_ok=True)
pathlib.Path("work/rel-%s/manifest.json" % ver).write_text(json.dumps(m, indent=2) + "\n")
print("manifest work/rel-%s/manifest.json" % ver)
PYEOF
ML=/data/data/com.termux/files/home/storage/AiAgent/mutant-league
python3 - "$VER" "$NOTE" "$COMMIT" "$PAGES_WASM_SHA" "$APK_SHA" <<'PYEOF'
import sys, time, pathlib
ver, note, commit, wsha, asha = sys.argv[1:6]
ml = pathlib.Path("/data/data/com.termux/files/home/storage/AiAgent/mutant-league")
line = "%s v%s (frontend %s + tag v%s pushed, CI APK+Pages SUCCESS): %s wasm %s apk %s" % (
    time.strftime("%Y-%m-%d"), ver, commit, ver, note, wsha[:12], asha[:12])
cl = ml / "CHANGELOG.md"
cl.write_text(line + "\n" + cl.read_text())
ct = ml / "CURRENT_TASK.md"
ct.write_text(ct.read_text() + "\n## %s v%s SHIPPED (release.sh)\n- %s\n- CI wasm %s == APK wasm; Pages+APK green. Manifest work/rel-%s/manifest.json.\n" % (
    time.strftime("%Y-%m-%d"), ver, line, wsha[:12], ver))
print("ledger updated")
PYEOF
cd "$ML" && git add CHANGELOG.md CURRENT_TASK.md && git commit -m "Ledger $VER: released $COMMIT (APK+Pages green, surfaces identical)" | head -2

echo ""
echo "================ RELEASE $VER DONE ================"
echo "frontend $COMMIT tag v$VER | CI wasm $PAGES_WASM_SHA | APK $APK_SHA"
echo "Pages == APK: IDENTICAL. Mirror with scratch/mirror_release.js, then SAVE the generator."
echo "=================================================="
