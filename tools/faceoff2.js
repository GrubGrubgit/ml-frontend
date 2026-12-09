// f1642 gate v2 (node): SINGLE ml_boot(2500); pads + trap poll inside ml_frame hook.
const fs = require("fs");
const ROM_PATH = process.env.ML_ROM || "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/Mutant League Hockey (USA, Europe).md";
const WASM_PATH = process.argv[2] || "build/ml_spike.wasm";
const FRAMES = parseInt(process.argv[3] || "2500", 10);
const USE6 = (process.argv[4] !== "th3");
const SCHED=[[470,32,0],[495,0,0],[600,2,2],[650,0,0],[700,16,0],[730,0,0],[800,0,8],[850,0,0],[900,32,0],[930,0,0],[1000,2,2],[1050,16,0],[1100,0,0],[1200,0,4],[1300,16,0],[1350,0,0],[1500,0,8],[1600,0,16],[1700,0,0],[1800,1,1],[1900,0,32],[2000,0,0],[2100,32,0],[2150,0,0]];
function padFor(f){let p=[0,0];for(const s2 of SCHED){if(s2[0]<=f)p=[s2[1],s2[2]];else break;}return p;}
async function runOnce(wasm, rom) {
  let edges = 0, trapped = null;
  let inst;
  const setPad = (p) => {
    const e = inst.exports;
    if (USE6 && e.ml_pad_th6) { e.ml_pad_th6(0, p[0], p[1], 0); e.ml_pad_th6(1, 0, 0, 0); }
    else { e.ml_pad_th(0, p[0], p[1]); e.ml_pad_th(1, 0, 0); }
  };
  inst = (await WebAssembly.instantiate(wasm, { env: {
    ml_exit() { const e = new Error("ml_exit"); e.mlExit = true; throw e; },
    ml_frame(f) {
      const e = inst.exports;
      try {
        setPad(padFor(edges));
        try { e.ml_present(); } catch (x) {}
        if (edges % 100 === 0) {
          try {
            const _fb = Buffer.from(e.memory.buffer.slice(e.ml_fb_ptr(), e.ml_fb_ptr() + 320*224*4));
            const _rgb = Buffer.alloc(320*224*3);
            for (let _i = 0, _j = 0; _i < _fb.length; _i += 4, _j += 3) { _rgb[_j] = _fb[_i]; _rgb[_j+1] = _fb[_i+1]; _rgb[_j+2] = _fb[_i+2]; }
            fs.writeFileSync("work/faceoff/h" + edges + ".ppm", Buffer.concat([Buffer.from("P6\n320 224\n255\n"), _rgb]));
          } catch (x) {}
        }
        if (e.ml_trap_flag && e.ml_trap_flag()) {
          let s = "";
          try {
            if (e.ml_trap_namep) {
              const m = new Uint8Array(e.memory.buffer);
              const np = e.ml_trap_namep() >>> 0;
              for (let i = 0; i < 32 && m[np + i]; i++) s += String.fromCharCode(m[np + i]);
            }
          } catch (x) {}
          let v = 0;
          try { if (e.ml_trap_code) v = e.ml_trap_code() | 0; } catch (x) {}
          const t = new Error("trap");
          t.trap = { frame: edges + 1, name: s, val: v };
          throw t;
        }
      } catch (err) { if (err && err.trap) throw err; throw err; }
      edges++;
      if (edges % 250 === 0) console.log("prog edges=" + edges + " hash=" + inst.exports.ml_hash().toString(16));
    } } })).instance;
  const e = inst.exports;
  new Uint8Array(e.memory.buffer).set(rom, e.ml_mem_ptr());
  try { e.ml_boot(FRAMES); }
  catch (err) {
    if (err && err.trap) return { trapped: err.trap, edges };
    if (!err || !err.mlExit) throw err;
  }
  e.ml_present();
  const m = new Uint8Array(e.memory.buffer);
  const p = e.ml_fb_ptr();
  let nz = 0;
  for (let i = 0; i < 320 * 224 * 4; i += 4) if (m[p+i] | m[p+i+1] | m[p+i+2]) nz++;
  return { hash: e.ml_hash().toString(16), no: e.ml_frame_no(), edges, nz };
}
(async () => {
  const wasm = fs.readFileSync(WASM_PATH);
  const rom = fs.readFileSync(ROM_PATH);
  if (rom.length !== 2097152) { console.error("FAIL rom size " + rom.length); process.exit(1); }
  const a = await runOnce(wasm, rom);
  if (a.trapped) { console.log("TRAP f=" + a.trapped.frame + " name=" + a.trapped.name + " val=" + a.trapped.val); process.exit(3); }
  console.log("pad=" + (USE6 ? "th6" : "th3") + " run1 hash=" + a.hash + " no=" + a.no + " edges=" + a.edges + " nz=" + a.nz);
  const b = await runOnce(wasm, rom);
  if (b.trapped) { console.log("TRAP f=" + b.trapped.frame + " name=" + b.trapped.name + " val=" + b.trapped.val); process.exit(3); }
  console.log("run2 hash=" + b.hash + " no=" + b.no + " edges=" + b.edges + " nz=" + b.nz);
  const ok = a.hash === b.hash && a.edges === FRAMES && b.edges === FRAMES && a.nz > 1000;
  console.log(ok ? "F1642-OK" : "FAIL det/video");
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
