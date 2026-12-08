// P3 node gate: scripted pads through the per-vblank ml_frame import
// (throw-to-stop like BM playtest.mjs). No browser needed.
// Gates: script determinism x2 identical, idle-vs-script diverge,
// P2-port liveness, musical audio over the run, edge counts exact.
import { readFileSync } from "fs";
const ROM_PATH = process.env.ML_ROM || "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/Mutant League Hockey (USA, Europe).md";
const WASM = new URL("../build/ml_spike.wasm", import.meta.url);
const START = 128, UP = 1, DOWN = 2, LEFT = 4, RIGHT = 8, A = 16, B = 32, C = 64;
function t0t1(m) {
  let t0 = 0, t1 = 0;
  if (m & UP) t0 |= 1;
  if (m & DOWN) t0 |= 2;
  if (m & A) t0 |= 16;
  if (m & START) t0 |= 32;
  if (m & LEFT) t1 |= 4;
  if (m & RIGHT) t1 |= 8;
  if (m & B) t1 |= 16;
  if (m & C) t1 |= 32;
  return [t0, t1];
}
function scriptAt(f) {
  let m1 = 0;
  if (f >= 10 && f < 30) m1 = START;
  else if (f < 120) m1 = 0;
  else if (f < 200) m1 = RIGHT;
  else if (f < 230) m1 = RIGHT | B;
  else m1 = 0;
  return [m1, 0];
}
function p2scriptAt(f) {
  if (f >= 10 && f < 30) return [0, START];
  return [0, 0];
}
async function run(padFn, K) {
  const wasmBytes = readFileSync(WASM);
  const rom = readFileSync(ROM_PATH);
  let inst = null;
  const hashes = [];
  let peak = 0, edges = 0;
  const p = await WebAssembly.instantiate(wasmBytes, {
    env: {
      ml_exit() { const e = new Error("ml_exit"); e.mlExit = true; throw e; },
      ml_frame(f) {
        edges++;
        const ex = inst.exports;
        const [m1, m2] = padFn(f);
        const t = t0t1(m1), u = t0t1(m2);
        ex.ml_pad_th(0, t[0], t[1]);
        ex.ml_pad_th(1, u[0], u[1]);
        ex.ml_present();
        ex.ml_audio_fill();
        const pcm = new Int16Array(ex.memory.buffer, ex.ml_audio_ptr(), ex.ml_audio_n());
        for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; }
        hashes.push(ex.ml_hash().toString(16));
        if (f + 1 >= K) throw new Error("STOP");
      },
    },
  });
  inst = p.instance;
  const ex = inst.exports;
  new Uint8Array(ex.memory.buffer).set(new Uint8Array(rom), ex.ml_mem_ptr());
  try { ex.ml_boot(K); }
  catch (e) { if (e.message !== "STOP" && !e.mlExit) throw e; }
  return { hashes, peak, edges };
}
let fails = 0;
const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + " " + n + (info ? " " + info : "")); if (!ok) fails++; };
const K = 300;
const idle = () => [0, 0];
const r1 = await run(scriptAt, K);
const r2 = await run(scriptAt, K);
const r0 = await run(idle, K);
const rP2 = await run(p2scriptAt, K);
check("script-determinism", JSON.stringify(r1.hashes) === JSON.stringify(r2.hashes), "frames=" + r1.hashes.length);
check("script-diverges-idle", r1.hashes[K - 1] !== r0.hashes[K - 1]);
check("p2port-live", rP2.hashes[K - 1] !== r0.hashes[K - 1]);
check("script-audio", r1.peak > 0, "peak=" + r1.peak);
check("edges-exact", r1.edges === K && r0.edges === K && rP2.edges === K);
check("hashlog-len", r1.hashes.length === K);
if (fails) { console.error("FAIL " + fails); process.exit(1); }
console.log("PLAYTEST-OK");
