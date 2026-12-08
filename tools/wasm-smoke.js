// wasm-smoke.js -- cloud/device smoke: magic + exact imports + required exports.
// No ROM needed. usage: node tools/wasm-smoke.js [spike.wasm] [gx.wasm]
var fs = require("fs");
var spike = process.argv[2] || "build/ml_spike.wasm";
var gx = process.argv[3] || "build/gx.wasm";
function fail(m) { console.error("wasm-smoke-FAIL " + m); process.exit(1); }
function load(f) {
  var b = fs.readFileSync(f);
  if (b[0] !== 0 || b[1] !== 97 || b[2] !== 115 || b[3] !== 109) fail("bad magic " + f);
  return { mod: new WebAssembly.Module(b), bytes: b.length };
}
var s = load(spike);
var si = WebAssembly.Module.imports(s.mod).map(function (i) { return i.module + "." + i.name; });
if (JSON.stringify(si) !== JSON.stringify(["env.ml_frame", "env.ml_exit"])) fail("spike imports " + JSON.stringify(si));
var se = WebAssembly.Module.exports(s.mod).map(function (e) { return e.name; });
["memory", "ml_boot", "ml_mem_ptr", "ml_fb_ptr", "ml_hash", "ml_audio_fill", "ml_pad_th", "ml_pad_th6", "ml_present", "ml_audio_ptr", "ml_audio_n"].forEach(function (n) { if (se.indexOf(n) < 0) fail("spike missing " + n); });
var g = load(gx);
var gi = WebAssembly.Module.imports(g.mod).map(function (i) { return i.name; }).sort();
if (JSON.stringify(gi) !== JSON.stringify(["cos", "exp", "floor", "log", "pow", "sin"])) fail("gx imports " + JSON.stringify(gi));
var ge = WebAssembly.Module.exports(g.mod).map(function (e) { return e.name; });
["memory", "malloc", "gx_boot", "gx_frame", "gx_video", "gx_video_w", "gx_video_h", "gx_video_pitch", "gx_set_pad", "gx_audio_update", "gx_system_hw"].forEach(function (n) { if (ge.indexOf(n) < 0) fail("gx missing " + n); });
console.log("wasm-smoke-ok spike=" + s.bytes + " gx=" + g.bytes);
