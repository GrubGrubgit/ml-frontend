// faceoff.js -- shell-identical pads (bus.js mlToT0T1/mlToExtra + th6); Start f10-30 then idle.
// Usage: node tools/faceoff.js [frames=1300]. Dumps g<F>.ppm + hash + RMS to work/faceoff3/.
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { mlToT0T1, mlToExtra } from "../src/input/bus.js";
const ROM_PATH = process.env.ML_ROM || "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/Mutant League Hockey (USA, Europe).md";
const WASM = new URL("../build/ml_spike.wasm", import.meta.url);
const K = parseInt(process.argv[2] || "1300", 10);
const START = 128;
mkdirSync("work/faceoff", { recursive: true });
let inst = null;
const setPad = (m1, m2) => {
  const e = inst.exports;
  const t = mlToT0T1(m1 | 0), u = mlToT0T1(m2 | 0);
  if (typeof e.ml_pad_th6 === "function") { e.ml_pad_th6(0, t[0], t[1], mlToExtra(m1 | 0)); e.ml_pad_th6(1, u[0], u[1], mlToExtra(m2 | 0)); }
  else { e.ml_pad_th(0, t[0], t[1]); e.ml_pad_th(1, u[0], u[1]); }
};
const p = await WebAssembly.instantiate(readFileSync(WASM), { env: {
  ml_exit() { throw new Error("STOP"); },
  ml_frame(f) {
    const ex = inst.exports;
    setPad((((f >= 43 && f < 63) || (f >= 443 && f < 463) || (f >= 843 && f < 863)) ? START : 0), 0);
    ex.ml_present(); ex.ml_audio_fill();
    const pcm = new Int16Array(ex.memory.buffer, ex.ml_audio_ptr(), ex.ml_audio_n());
    let se = 0; for (let i = 0; i < pcm.length; i++) se += pcm[i] * pcm[i];
    const h = ex.ml_hash().toString(16);
    if (f % 60 === 0 || f === K - 1) {
      const fb = Buffer.from(ex.memory.buffer.slice(ex.ml_fb_ptr(), ex.ml_fb_ptr() + 320 * 224 * 4));
      const rgb = Buffer.alloc(320 * 224 * 3);
      for (let i = 0, j = 0; i < fb.length; i += 4, j += 3) { rgb[j] = fb[i]; rgb[j+1] = fb[i+1]; rgb[j+2] = fb[i+2]; }
      writeFileSync("work/faceoff3/g" + f + ".ppm", Buffer.concat([Buffer.from("P6\n320 224\n255\n"), rgb]));
      console.log("g f=" + f + " hash=" + h + " rms=" + Math.sqrt(se / pcm.length).toFixed(1));
    }
    if (f + 1 >= K) throw new Error("STOP");
  }
}});
inst = p.instance;
new Uint8Array(inst.exports.memory.buffer).set(new Uint8Array(readFileSync(ROM_PATH)), inst.exports.ml_mem_ptr());
try { inst.exports.ml_boot(K); } catch (e) { if (e.message !== "STOP" && !e.mlExit) throw e; }
console.log("FACEOFF-SHELL-DONE frames=" + K);
