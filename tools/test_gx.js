// GX core regression (node): boot + determinism + title trajectory + input + audio.
// Recorded values from proven spike (parent d497275): f120 black b7fe5dc5,
// f400 title 9d3fc315, title MAD 0.0 vs oracle play-ora-f1400 (PIL, manual).
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const ROMS = ["/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/hockey.md"];
function fail(m) { console.log("GX-FAIL " + m); process.exit(1); }
async function boot(romPath, wasmPath) {
  const rom = fs.readFileSync(romPath);
  const wasm = fs.readFileSync(wasmPath);
  const env = { pow: Math.pow, sin: Math.sin, cos: Math.cos, exp: Math.exp, floor: Math.floor, log: Math.log };
  const r = await WebAssembly.instantiate(wasm, { env });
  const e = r.instance.exports;
  const p = e.malloc(rom.length);
  new Uint8Array(e.memory.buffer).set(rom, p);
  const rc = e.gx_boot(p, rom.length);
  return { e, rc };
}
function vhash(e) {
  const w = e.gx_video_w(), h = e.gx_video_h(), pt = e.gx_video_pitch(), vp = e.gx_video();
  const m = new Uint8Array(e.memory.buffer);
  let hh = 0x811c9dc5 >>> 0;
  for (let y = 0; y < h; y++) { const o = vp + y * pt; for (let x = 0; x < w * 4; x++) { hh ^= m[o + x]; hh = Math.imul(hh, 0x01000193) >>> 0; } }
  return { hash: hh.toString(16), w, h };
}
(async () => {
  const wasmPath = path.join(ROOT, "build", "gx.wasm");
  if (!fs.existsSync(wasmPath)) fail("no build/gx.wasm (run tools/build_gx.sh)");
  const a = await boot(ROMS[0], wasmPath);
  if (a.rc !== 0) fail("boot rc=" + a.rc);
  if (a.e.gx_system_hw() !== 0x80) fail("hw=" + a.e.gx_system_hw());
  const traj = [];
  for (let f = 1; f <= 400; f++) { a.e.gx_frame(); if (f === 120 || f === 400) traj.push(vhash(a.e).hash); }
  if (traj[0] !== "b7fe5dc5") fail("f120=" + traj[0]);
  if (traj[1] !== "9d3fc315") fail("f400=" + traj[1]);
  const b = await boot(ROMS[0], wasmPath);
  const tb = [];
  for (let f = 1; f <= 400; f++) { b.e.gx_frame(); if (f === 120 || f === 400) tb.push(vhash(b.e).hash); }
  if (tb[0] !== traj[0] || tb[1] !== traj[1]) fail("non-deterministic");
  for (let f = 401; f <= 460; f++) { a.e.gx_set_pad(0, 0x80); a.e.gx_frame(); }
  const pushed = vhash(a.e).hash;
  for (let f = 401; f <= 460; f++) { b.e.gx_frame(); }
  const idle = vhash(b.e).hash;
  if (pushed === idle) fail("start-noop");
  const c = await boot(ROMS[0], wasmPath);
  for (let f = 1; f <= 300; f++) { c.e.gx_set_pad(0, 4095); c.e.gx_set_pad(1, 4095); c.e.gx_frame(); }
  const soak = vhash(c.e).hash;
  const d = await boot(ROMS[0], wasmPath);
  for (let f = 1; f <= 300; f++) { d.e.gx_frame(); }
  const idle300 = vhash(d.e).hash;
  if (soak === idle300) fail('12bit-noop soak='+soak);
  console.log('GX-12BIT soak='+soak+' idle300='+idle300);
  const an = a.e.gx_audio_update();
  if (an !== 735) fail("audio-n=" + an);
  console.log("GX-OK boot=0 hw=80 f120=" + traj[0] + " f400=" + traj[1] + " det=1 input=1 audio=" + an);
})().catch(e => fail("throw:" + (e && e.message)));
