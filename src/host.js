// src/host.js -- ML game host: spawn, suspension stepping, pad log, replay.
// Owns the ONLY access to compiled game code: shells and headless scripts
// drive the engine exclusively through MLGameHost. ONE ml_boot(0) call runs
// the game; the host steps it through the per-vblank ml_frame import
// (Suspending in browser = exact C stack, resumed by go(); plain throw in
// node). Frame accounting is consumption-based: every latched edge is
// consumed exactly once, in order. Pads install while suspended, so they
// apply to the upcoming frame, and are recorded per consumed edge.
// Save/load is replay by determinism: pad log + frame count; restore =
// fresh spawn + fast-forward with post-restore hash check. No stack capture.
import { mlToT0T1, mlToExtra } from "./input/bus.js";
const FBW = 320, FBH = 224, VBYTES = FBW * FBH * 4, PCMN = 735;
export function MLGameHost() {
  this.inst = null;
  this.consumed = 0;
  this.f0 = 0;
  this.padLog = [];
  this.hashLog = [];
  this.audioTotal = 0;
  this.curVideo = new Uint8Array(0);
  this.curAudio = new Int16Array(0);
  this.curHash = "0";
  this.curFrame = 0;
  this._pending = [];
  this._fatal = null;
  this._wasmUrl = null;
  this._rom = null;
}
MLGameHost.prototype.frame = function () { return this.consumed - this.f0; };
MLGameHost.prototype.hash = function () { return this.curHash; };
MLGameHost.prototype.videoBytes = function () { return this.curVideo; };
MLGameHost.prototype.audioFrame = function () { return this.curAudio.slice(); };
MLGameHost.prototype.onFrame = function (f) {
  const self = this;
  const ex = this.inst.exports;
  try { if (this.cheatsApply) this.cheatsApply(ex); } catch (eC) {}
  try { ex.ml_present(); } catch (eP) { var _tp = false; try { _tp = !!(ex.ml_trap_flag && ex.ml_trap_flag()); } catch (eT) {} if (_tp) throw eP; }
  try { ex.ml_audio_fill(); } catch (eA) { var _ta = false; try { _ta = !!(ex.ml_trap_flag && ex.ml_trap_flag()); } catch (eU) {} if (_ta) throw eA; }
  const mem = new Uint8Array(ex.memory.buffer);
  const vd = mem.slice(ex.ml_fb_ptr(), ex.ml_fb_ptr() + VBYTES);
  const ab = new Int16Array(ex.memory.buffer.slice(ex.ml_audio_ptr(), ex.ml_audio_ptr() + PCMN * 2));
  const h = ex.ml_hash().toString(16);
  const fr = ex.ml_frame_no ? ex.ml_frame_no() : f;
  this.hashLog.push(h);
  this.audioTotal += PCMN;
  return new Promise(function (res) { self._pending.push({ f: f, res: res, vd: vd, ab: ab, h: h, fr: fr }); });
};
MLGameHost.prototype.nextEdge = async function () {
  if (this._fatal) throw this._fatal;
  while (this._pending.length === 0) {
    if (this._fatal) throw this._fatal;
    await new Promise(function (r) { setTimeout(r, 0); });
  }
  return this._pending.shift();
};
MLGameHost.prototype.spawn = async function (wasmUrl, romBytes) {
  this.inst = null;
  this.consumed = 0;
  this.f0 = 0;
  this.padLog = [];
  this.hashLog = [];
  this.audioTotal = 0;
  this.curVideo = new Uint8Array(0);
  this.curAudio = new Int16Array(0);
  this.curHash = "0";
  this.curFrame = 0;
  this._pending = [];
  this._fatal = null;
  this._wasmUrl = wasmUrl;
  this._rom = romBytes;
  const self = this;
  let wasm;
  if (wasmUrl instanceof ArrayBuffer || wasmUrl instanceof Uint8Array) wasm = wasmUrl;
  else {
    const resp = await fetch(wasmUrl);
    if (!resp.ok) throw new Error("wasm-fetch:" + resp.status);
    wasm = await resp.arrayBuffer();
  }
  const suspFrame = (typeof WebAssembly.Suspending === "function")
    ? new WebAssembly.Suspending(function (f) { return self.onFrame(f); })
    : (() => { throw new Error("no-suspend"); })();
  const r = await WebAssembly.instantiate(wasm, {
    env: {
      ml_exit() { const e = new Error("ml_exit"); e.mlExit = true; throw e; },
      ml_frame: suspFrame,
    },
  });
  this.inst = r.instance;
  const ex = this.inst.exports;
  new Uint8Array(ex.memory.buffer).set(new Uint8Array(romBytes), ex.ml_mem_ptr());
  const boot = WebAssembly.promising ? WebAssembly.promising(ex.ml_boot) : null;
  if (!boot) throw new Error("no-promising");
  const bootP = boot(0);
  bootP.then(function () { self._fatal = new Error("boot-returned"); },
    function (e) { self._fatal = e; });
  const e0 = await this.nextEdge();
  this.consumed = 0;
  this.f0 = 0;
  this.padLog = [];
  this.hashLog = [];
  this.curVideo = e0.vd;
  this.curAudio = e0.ab;
  this.curHash = e0.h;
  this.curFrame = e0.fr;
  e0.res(0);
  return this.frame();
};
MLGameHost.prototype.trapInfo = function () {
  try {
    var ex = this.inst && this.inst.exports;
    if (!ex || typeof ex.ml_trap_flag !== "function") return null;
    if (!ex.ml_trap_flag()) return null;
    var s = "";
    if (typeof ex.ml_trap_namep === "function") {
      try {
        var mem = new Uint8Array(ex.memory.buffer);
        var np = ex.ml_trap_namep() >>> 0;
        for (var i = 0; i < 32 && mem[np + i]; i++) s += String.fromCharCode(mem[np + i]);
      } catch (eN) {}
    }
    var v = 0;
    if (typeof ex.ml_trap_code === "function") { try { v = ex.ml_trap_code() | 0; } catch (eC) {} }
    return { name: s, val: v };
  } catch (e) { return null; }
};
MLGameHost.prototype.cheatsApply = null;
MLGameHost.prototype.go = async function (n, pad1, pad2) {
  const hashes = [];
  const t = mlToT0T1(pad1 | 0);
  const u = mlToT0T1(pad2 | 0);
  const ex1 = mlToExtra(pad1 | 0);
  const ex2 = mlToExtra(pad2 | 0);
  if (!this.inst) throw new Error("no-inst");
  const th6 = (typeof this.inst.exports.ml_pad_th6 === "function");
  for (let i = 0; i < n; i++) {
    const e = await this.nextEdge();
    if (th6) {
      this.inst.exports.ml_pad_th6(0, t[0], t[1], ex1);
      this.inst.exports.ml_pad_th6(1, u[0], u[1], ex2);
    } else {
      this.inst.exports.ml_pad_th(0, t[0], t[1]);
      this.inst.exports.ml_pad_th(1, u[0], u[1]);
    }
    this.padLog.push([(pad1 | 0) & 4095, (pad2 | 0) & 4095]);
    this.curVideo = e.vd;
    this.curAudio = e.ab;
    this.curHash = e.h;
    this.curFrame = e.fr;
    hashes.push(e.h);
    this.consumed++;
    e.res(0);
  }
  return hashes;
};
MLGameHost.prototype.step = async function (pad1, pad2) {
  await this.go(1, pad1, pad2);
  return { frame: this.frame(), hash: this.hash() };
};
MLGameHost.prototype.reset = async function () {
  return this.spawn(this._wasmUrl, this._rom);
};
MLGameHost.prototype.save = function () {
  return { v: 1, engine: "wasm", game: "mlh", frame: this.frame(), hash: this.curHash, pads: this.padLog.slice(0, this.frame()) };
};
MLGameHost.prototype.load = async function (data, onProgress) {
  if (!data || data.v !== 1 || !Array.isArray(data.pads)) throw new Error("no-save");
  await this.spawn(this._wasmUrl, this._rom);
  const n = data.pads.length;
  let i = 0, last = -1;
  while (i < n) {
    const q1 = data.pads[i][0], q2 = data.pads[i][1];
    let j = i;
    while (j < n && data.pads[j][0] === q1 && data.pads[j][1] === q2) j++;
    await this.go(j - i, q1, q2);
    i = j;
    if (onProgress) {
      const pc = Math.floor(i * 10 / n);
      if (pc !== last) { last = pc; try { onProgress(i, n); } catch (e) {} }
    }
  }
  if (data.hash != null && String(this.hash()) !== String(data.hash)) throw new Error("load-mismatch");
  return this.frame();
};
