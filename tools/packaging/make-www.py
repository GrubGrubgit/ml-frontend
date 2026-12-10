#!/usr/bin/env python3
"""Assemble dist/www -- the offline WebView bundle for ML Hockey.

Reads the frontend root (index.html + src/ + build/ml_spike.wasm +
manifest.webmanifest + sw.js), writes dist/www/ with:
  - index.html patched so an in-app WebView is treated as in-app
    (service worker disabled inside the APK, like ?inapp=1):
    INAPP also true when window.cordova exists, protocol is file:,
    or hostname is localhost.
  - sw.js VERSION stamped to the requested --version (browser PWA only).
  - www/PACKAGING.json provenance (version, git sha, wasm sha256,
    per-file sha256 manifest for cross-surface identity checks).

Fails loudly if any expected anchor is missing or any https:// URL
survives in the shipped HTML/JS (all game code + art must be local).

Usage: python3 tools/packaging/make-www.py [--version X.Y.Z]
(default: frontend/VERSION file, else 0.1.0)
"""
import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WWW = REPO / "dist" / "www"
NL = chr(10)

INAPP_ANCHOR = 'var INAPP = location.search.indexOf("inapp=1") >= 0;'
INAPP_REPLACEMENT = (
    'var INAPP = location.search.indexOf("inapp=1") >= 0 '
    '|| !!window.cordova '
    '|| location.protocol === ' + chr(39) + 'file:' + chr(39) + ' '
    '|| location.hostname === ' + chr(39) + 'localhost' + chr(39) + ';'
)
SW_ANCHOR = 'var VERSION = "ml-v1";'


def git_sha():
    try:
        return subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=str(REPO), text=True,
        ).strip()
    except Exception:
        return "unknown"


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1048576), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", default=None)
    args = ap.parse_args()
    ver = args.version
    if not ver:
        ver_file = REPO / "VERSION"
        ver = ver_file.read_text(encoding="utf-8").strip() if ver_file.is_file() else "0.1.0"

    for name in ("index.html", "src", "manifest.webmanifest", "sw.js"):
        if not (REPO / name).exists():
            sys.exit("missing frontend input: " + name)
    wasm = REPO / "build" / "ml_spike.wasm"
    if not wasm.is_file() or wasm.stat().st_size == 0:
        sys.exit("missing frontend input: build/ml_spike.wasm")

    html = (REPO / "index.html").read_text(encoding="utf-8")
    if INAPP_ANCHOR not in html:
        sys.exit("anchor missing, refusing to guess: INAPP detection")
    html = html.replace(INAPP_ANCHOR, INAPP_REPLACEMENT)

    sw = (REPO / "sw.js").read_text(encoding="utf-8")
    if SW_ANCHOR not in sw:
        sys.exit("anchor missing, refusing to guess: sw VERSION")
    sw = sw.replace(SW_ANCHOR, 'var VERSION = "ml-' + ver + '";')

    for _i in range(15):
        shutil.rmtree(WWW, ignore_errors=True)
        time.sleep(1)
        if not WWW.exists() and not WWW.is_symlink():
            break
    (WWW / "src").mkdir(parents=True, exist_ok=True)
    (WWW / "build").mkdir(parents=True, exist_ok=True)
    (WWW / "index.html").write_text(html, encoding="utf-8")
    (WWW / "sw.js").write_text(sw, encoding="utf-8")
    shutil.copy2(REPO / "manifest.webmanifest", WWW / "manifest.webmanifest")
    SKIP_SUFFIXES = {".c", ".h", ".o", ".obj", ".a", ".lib", ".pyc"}
    for src_dir in sorted((REPO / "src").rglob("*")):
        if src_dir.is_dir():
            (WWW / src_dir.relative_to(REPO)).mkdir(parents=True, exist_ok=True)
        elif src_dir.is_file():
            if src_dir.suffix in SKIP_SUFFIXES:
                continue
            shutil.copy2(src_dir, WWW / src_dir.relative_to(REPO))
    shutil.copy2(wasm, WWW / "build" / "ml_spike.wasm")
    gxw = REPO / "build" / "gx.wasm"
    gx_sha = None
    if gxw.is_file() and gxw.stat().st_size > 0:
        shutil.copy2(gxw, WWW / "build" / "gx.wasm")
        gx_sha = sha256_file(WWW / "build" / "gx.wasm")

    files = {}
    for p in sorted(WWW.rglob("*")):
        if p.is_file() and p.name != "PACKAGING.json":
            files[str(p.relative_to(WWW))] = sha256_file(p)

    (WWW / "PACKAGING.json").write_text(json.dumps({
        "version": ver, "git": git_sha(), "built": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "note": "offline WebView bundle; SW disabled in-app; all code local",
        "wasm_sha256": sha256_file(WWW / "build" / "ml_spike.wasm"),
        "gx_sha256": gx_sha,
        "file_count": len(files),
        "files": files,
    }, indent=2) + NL, encoding="utf-8")

    bad = []
    for path in [WWW / "index.html"] + sorted((WWW / "src").rglob("*.js")):
        for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if "https://" in line:
                bad.append(str(path.relative_to(WWW)) + ":" + str(i))
    if bad:
        sys.exit("remote URLs survive in shipped bundle: " + ", ".join(bad[:10]))

    n = sum(1 for _ in WWW.rglob("*"))
    total = sum(p.stat().st_size for p in WWW.rglob("*") if p.is_file())
    print("www: " + str(n) + " entries, " + str(total) + " bytes")
    print("wasm: " + sha256_file(WWW / "build" / "ml_spike.wasm"))
    print("MAKE_WWW_OK")


if __name__ == "__main__":
    main()
