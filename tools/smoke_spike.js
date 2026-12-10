// P3 gate (node): K=40 determinism/pad/fb + K=250 musical + per-vblank ml_frame edge count.
const fs = require("fs");
const ROM_PATH = process.env.ML_ROM || "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/Mutant League Hockey (USA, Europe).md";
function fnv(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
async function boot(wasmBytes, rom, p1, p2, K) {
  let edges = 0;
  const inst = (await WebAssembly.instantiate(wasmBytes, {
    env: { ml_exit() { const e = new Error("ml_exit"); e.mlExit = true; throw e; },
           ml_frame(f) { edges++; } },
  })).instance;
  const e = inst.exports;
  const U8 = () => new Uint8Array(e.memory.buffer);
  U8().set(rom, e.ml_mem_ptr());
  e.ml_pad_th(0, p1[0], p1[1]);
  e.ml_pad_th(1, p2[0], p2[1]);
  try { e.ml_boot(K); }
  catch (err) { if (!err || !err.mlExit) throw err; }
  e.ml_present();
  e.ml_audio_fill();
  const fbPtr = e.ml_fb_ptr(), fbLen = 320 * 224 * 4;
  const fbBytes = U8().slice(fbPtr, fbPtr + fbLen);
  let nz = 0;
  for (let i = 0; i < fbBytes.length; i += 4) {
    if (fbBytes[i] | fbBytes[i+1] | fbBytes[i+2]) nz++;
  }
  const pcm = new Int16Array(e.memory.buffer, e.ml_audio_ptr(), e.ml_audio_n());
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; }
  return { hash: e.ml_hash().toString(16), fb: fnv(fbBytes), nz, peak, edges };
}
(async () => {
  const wasm = fs.readFileSync(process.argv[2] || "build/ml_spike.wasm");
  const rom = fs.readFileSync(ROM_PATH);
  if (rom.length !== 2097152) { console.error("FAIL rom size " + rom.length); process.exit(1); }
  const idle = [[0, 0], [0, 0]], start = [[0x20, 0x00], [0, 0]];
  const a = await boot(wasm, rom, idle[0], idle[1], 40);
  const b = await boot(wasm, rom, idle[0], idle[1], 40);
  const c = await boot(wasm, rom, start[0], start[1], 40);
  const d = await boot(wasm, rom, idle[0], idle[1], 250);
  const d2 = await boot(wasm, rom, idle[0], idle[1], 280);
  const d3 = await boot(wasm, rom, idle[0], idle[1], 320);
  const checks = [
    ["determinism", a.hash === b.hash],
    ["fb-stable", a.fb === b.fb],
    ["fb-nonblank", a.nz > 1000],
    ["pad-diverge", a.hash !== c.hash],
    ["audio-idle40-silent", a.peak === 0],
    ["audio-long-audible-majority", [d, d2, d3].filter(function (x) { return x.peak > 0; }).length >= 2],
    ["edges-40", a.edges === 40 && b.edges === 40 && c.edges === 40],
    ["edges-250", d.edges === 250],
  ];
  for (const [n, ok] of checks) console.log((ok ? "PASS" : "FAIL") + " " + n);
  console.log("HASH idle40=" + a.hash + " start40=" + c.hash + " fb=" + a.fb + " nz=" + a.nz + " peak40=" + a.peak);
  console.log("LONG idle250 hash=" + d.hash + " fb=" + d.fb + " nz=" + d.nz + " peak=" + d.peak);
  console.log("AUD k250=" + d.peak + " k280=" + d2.peak + " k320=" + d3.peak);
  if (!checks.every((x) => x[1])) process.exit(1);
  console.log("SPIKE-OK");
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
