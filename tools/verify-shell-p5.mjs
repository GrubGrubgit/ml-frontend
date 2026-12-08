// verify-shell-p5.mjs -- P5 shell static suite (no boot, no IDB, no DOM).
// Usage (cwd = frontend/): node tools/verify-shell-p5.mjs
// Checks: production shell anchors, renderer modes, PWA files, placeholder
// routes, packaging outputs, wasm present, P3 frozen page intact.
import { readFileSync, statSync, existsSync } from "fs";
var pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } }
function has(s, t) { return s.indexOf(t) >= 0; }
var idx = readFileSync("index.html", "utf8");
var app = readFileSync("src/app.js", "utf8");
var rnd = readFileSync("src/video/renderer.js", "utf8");
var sw = readFileSync("sw.js", "utf8");
var mani = JSON.parse(readFileSync("manifest.webmanifest", "utf8"));
var ed = readFileSync("src/ui/editor.js", "utf8");
var enh = readFileSync("src/ui/enhance.js", "utf8");
var mkw = readFileSync("tools/packaging/make-www.py", "utf8");
ok("shell grid", has(idx, "startBtn") && has(idx, "resetBtn") && has(idx, "pauseBtn") && has(idx, "stopBtn"));
ok("slots row", has(idx, "slotSel") && has(idx, "saveBtn") && has(idx, "loadBtn") && has(idx, "shotBtn") && has(idx, "reportBtn"));
ok("movies row", has(idx, "movieBtn") && has(idx, "movieLoadBtn") && has(idx, "rPlayBtn") && has(idx, "rStopBtn") && has(idx, "recBtn"));
ok("settings", has(idx, "scaleSel") && has(idx, "filterSel") && has(idx, "volumeInput") && has(idx, "muteBtn") && has(idx, "keyRemapCtn") && has(idx, "padRemapCtn"));
ok("stretch option", has(idx, "value=stretch") || has(idx, "Stretch"));
ok("touch ui", has(idx, "touchInput") && has(idx, "touchCtn"));
ok("tweaks mount", has(idx, "tweakList"));
ok("editor entry", has(idx, "editorBtn") && has(idx, "edStub") && has(idx, "editorCtn"));
ok("enh entry", has(idx, "enhBtn") && has(idx, "enhStub") && has(idx, "enhCtn"));
ok("game select", has(idx, "MLH1") && has(idx, "MLF1"));
ok("rom loader", has(idx, "pickBtn") && has(idx, "romInput") && has(idx, "dropEl") && has(idx, "wipeBtn"));
ok("pack row", has(idx, "packBuildBtn") && has(idx, "packSaveBtn") && has(idx, "packLoadBtn") && has(idx, "packBootBtn") && has(idx, "packInfo") && has(idx, "metaEl"));
ok("log/status", has(idx, "logEl") && has(idx, "shellStatus") && has(idx, "statusEl") && has(idx, "padToast"));
ok("manifest link", has(idx, "manifest.webmanifest"));
ok("sw inapp anchor", has(idx, "inapp=1") && has(idx, "serviceWorker"));
ok("app module", has(idx, "src/app.js"));
ok("app renderer", has(app, "createRenderer") && has(app, "ML-P5-READY"));
ok("app pwa", has(app, "wireInstall"));
ok("app placeholders", has(app, "openEditor") && has(app, "openEnhancements") && has(app, "#/editor"));
ok("app agent", has(app, "window.ML") && has(app, "screenshot") && has(app, "stats"));
ok("app wasm path", has(app, "build/ml_spike.wasm"));
ok("renderer modes", has(rnd, "integer") && has(rnd, "fit") && has(rnd, "fill") && has(rnd, "stretch") && has(rnd, "nearest") && has(rnd, "bilinear"));
ok("renderer guest", has(rnd, "320") && has(rnd, "224") && has(rnd, "2d") && has(rnd, "webgl"));
ok("manifest icons", mani.icons && mani.icons.length === 3 && existsSync("src/icons/icon-192.png") && existsSync("src/icons/icon-512.png"));
ok("sw version", has(sw, "ml-v1") && has(sw, ".md") && has(sw, "testrom"));
ok("editor stub", has(ed, "spec-pending") && has(ed, "openEditor") && has(ed, "MLH1"));
ok("enh stub", has(enh, "spec-pending") && has(enh, "openEnhancements"));
ok("make-www wasm", has(mkw, "ml_spike.wasm"));
ok("make-www inapp", has(mkw, "INAPP_ANCHOR") && has(mkw, "cordova"));
ok("www built", existsSync("dist/www/index.html") && existsSync("dist/www/build/ml_spike.wasm"));
ok("apk files", existsSync("android/AndroidManifest.xml") && existsSync("android/apk_build.sh") && existsSync("android/src/dev/mlweb/frontend/MainActivity.java"));
ok("serve testrom", has(readFileSync("tools/serve.js", "utf8"), "testrom.md"));
ok("wd present", existsSync("tools/wd.js") && existsSync("tools/headless.sh"));
ok("p3 frozen", existsSync("tools/p3_page.html"));
ok("prefs stretch", has(readFileSync("src/ui/prefs.js", "utf8"), "stretch"));
ok("prefs slot", has(readFileSync("src/ui/prefs.js", "utf8"), "slot"));
ok("replay pause ui", has(idx, "rPauseBtn") && has(idx, "rRestartBtn"));
ok("replay machine", has(app, "replayPaused") && has(app, "replayState") && has(app, "movie-inc"));
ok("live smoke script", existsSync("tools/verify-shell-live.mjs"));
var noRemote = true, where = "";
var files = ["index.html", "src/app.js", "src/host.js", "src/ui/prefs.js", "src/ui/shell.js", "src/ui/pwa.js", "src/ui/tweaks.js", "src/video/renderer.js", "src/input/bus.js"];
for (var i = 0; i < files.length; i++) {
  var t = readFileSync(files[i], "utf8");
  if (t.indexOf("https://") >= 0) { noRemote = false; where = files[i]; break; }
}
ok("no remote urls", noRemote, where);
var wasmOk = false, wasmSize = 0;
try { var st = statSync("build/ml_spike.wasm"); wasmSize = st.size; wasmOk = wasmSize > 4000000; } catch (e) {}
ok("wasm present", wasmOk, String(wasmSize));
console.log(fail === 0 ? "RESULT ALL-GREEN" : "RESULT FAILURES=" + fail);
process.exit(fail === 0 ? 0 : 1);
