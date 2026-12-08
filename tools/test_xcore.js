// Cross-core differential (node, no chrome): recomp vs GX trajectories side by side.
// Asserts per-core determinism + input divergence; prints hashes as differential evidence.
// Phase maps differ by construction (GX-f200 ~= ora-f1400, recomp-f220 ~= same title); no equality claim.
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const ROM = "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/hockey.md";
function fnv(bytes) { let h = 0x811c9dc5; for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); }
async function recompRun(p1, K) {
  const wasm = fs.readFileSync(path.join(ROOT, "build", "ml_spike.wasm"));
  const rom = fs.readFileSync(ROM);
  const inst = (await WebAssembly.instantiate(wasm, { env: { ml_exit() { const e = new Error("x"); e.mlExit = true; throw e; }, ml_frame() {} } })).instance;
  const e = inst.exports, U8 = () => new Uint8Array(e.memory.buffer);
  U8().set(rom, e.ml_mem_ptr());
  e.ml_pad_th(0, p1[0], p1[1]); e.ml_pad_th(1, 0, 0);
  try { e.ml_boot(K); } catch (err) { if (!err || !err.mlExit) throw err; }
  e.ml_present();
  const fb = U8().slice(e.ml_fb_ptr(), e.ml_fb_ptr() + 320 * 224 * 4);
  return { hash: e.ml_hash().toString(16), fb: fnv(fb) };
}
async function gxRun(pad0, N) {
  const wasm = fs.readFileSync(path.join(ROOT, "build", "gx.wasm"));
  const rom = fs.readFileSync(ROM);
  const env = { pow: Math.pow, sin: Math.sin, cos: Math.cos, exp: Math.exp, floor: Math.floor, log: Math.log };
  const e = (await WebAssembly.instantiate(wasm, { env })).instance.exports;
  const p = e.malloc(rom.length);
  new Uint8Array(e.memory.buffer).set(rom, p);
  if (e.gx_boot(p, rom.length) !== 0) throw new Error("gx boot rc");
  const M = () => new Uint8Array(e.memory.buffer);
  const snap = () => { const w = e.gx_video_w(), h = e.gx_video_h(), pt = e.gx_video_pitch(), vp = e.gx_video(); let hh = 0x811c9dc5 >>> 0; const m = M(); for (let y = 0; y < h; y++) { const o = vp + y * pt; for (let x = 0; x < w * 4; x++) { hh ^= m[o + x]; hh = Math.imul(hh, 0x01000193) >>> 0; } } return hh.toString(16); };
  for (let f = 1; f <= N; f++) { if (pad0) e.gx_set_pad(0, pad0); e.gx_frame(); }
  return snap();
}
(async () => {
  const rIdle1 = await recompRun([0, 0], 40), rIdle2 = await recompRun([0, 0], 40);
  if (rIdle1.hash !== rIdle2.hash || rIdle1.fb !== rIdle2.fb) { console.log("XCORE-FAIL recomp-nondet"); process.exit(1); }
  const rStart = await recompRun([32, 0], 40);
  if (rStart.hash === rIdle1.hash) { console.log("XCORE-FAIL recomp-input-noop"); process.exit(1); }
  const g400a = await gxRun(0, 400), g400b = await gxRun(0, 400);
  if (g400a !== g400b) { console.log("XCORE-FAIL gx-nondet"); process.exit(1); }
  const gPushed = await gxRun(128, 460), gIdle = await gxRun(0, 460);
  if (gPushed === gIdle) { console.log("XCORE-FAIL gx-input-noop"); process.exit(1); }
  console.log("recomp idle40 hash=" + rIdle1.hash + " fb=" + rIdle1.fb);
  console.log("recomp start40 hash=" + rStart.hash + " fb=" + rStart.fb);
  console.log("gx f400=" + g400a + " (expect 9d3fc315)");
  console.log("gx pushed460=" + gPushed + " idle460=" + gIdle);
  if (g400a !== "9d3fc315") { console.log("XCORE-FAIL gx-trajectory"); process.exit(1); }
  console.log("XCORE-OK recomp-det=1 recomp-input=1 gx-det=1 gx-input=1");
})().catch(e => { console.log("XCORE-FAIL throw:" + (e && e.message)); process.exit(1); });
