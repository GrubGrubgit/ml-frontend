// src/gx/gx.js -- GX core browser host (selected via ?core=gx; default recomp path untouched).
// Contract mirrors tools/test_gx.js (node): boot(rom) -> rAF frames -> BGRA canvas -> stereo audio.
import { ML_UP, ML_DOWN, ML_LEFT, ML_RIGHT, ML_A, ML_B, ML_C, ML_START, ML_X, ML_Y, ML_Z, ML_MODE } from "../input/bus.js";
import { fetchFirst } from "../ui/shell.js";
const GX_WASM_URLS = ["build/gx.wasm", "src/ml/build/gx.wasm"];
const GX_UP = 1, GX_DOWN = 2, GX_LEFT = 4, GX_RIGHT = 8;
const GX_B = 16, GX_C = 32, GX_A = 64, GX_START = 128;
const GX_Z = 256, GX_Y = 512, GX_X = 1024, GX_MODE = 2048;
export function ml12ToGx(m) {
  let g = 0;
  if (m & ML_UP) g |= GX_UP;
  if (m & ML_DOWN) g |= GX_DOWN;
  if (m & ML_LEFT) g |= GX_LEFT;
  if (m & ML_RIGHT) g |= GX_RIGHT;
  if (m & ML_A) g |= GX_A;
  if (m & ML_B) g |= GX_B;
  if (m & ML_C) g |= GX_C;
  if (m & ML_START) g |= GX_START;
  if (m & ML_X) g |= GX_X;
  if (m & ML_Y) g |= GX_Y;
  if (m & ML_Z) g |= GX_Z;
  if (m & ML_MODE) g |= GX_MODE;
  return g;
}
export class GxHost {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.inst = null;
    this.padA = 0; this.padB = 0;
    this.running = false;
    this.raf = 0;
    this.actx = null;
    this.anext = 0;
    this.img = null;
  }
  async boot(romBytes) {
    const wasm = (await fetchFirst(GX_WASM_URLS, "gx wasm")).bytes;
    const env = { pow: Math.pow, sin: Math.sin, cos: Math.cos, exp: Math.exp, floor: Math.floor, log: Math.log };
    const r = await WebAssembly.instantiate(wasm, { env });
    this.inst = r.instance;
    const e = this.inst.exports;
    const p = e.malloc(romBytes.length);
    if (!p) throw new Error("gx malloc fail");
    new Uint8Array(e.memory.buffer).set(romBytes, p);
    const rc = e.gx_boot(p, romBytes.length);
    if (rc !== 0) throw new Error("gx boot rc=" + rc);
    const w = e.gx_video_w(), h = e.gx_video_h();
    this.canvas.width = w; this.canvas.height = h;
    this.img = this.ctx.createImageData(w, h);
    this.actx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 44100 });
    this.anext = this.actx.currentTime + 0.1;
    return { w, h, hw: e.gx_system_hw() };
  }
  setPads(a12, b12) { this.padA = ml12ToGx(a12); this.padB = ml12ToGx(b12); }
  frame() {
    const e = this.inst.exports;
    e.gx_set_pad(0, this.padA);
    e.gx_set_pad(1, this.padB);
    e.gx_frame();
    this.present();
    this.audio();
  }
  present() {
    const e = this.inst.exports;
    const w = e.gx_video_w(), h = e.gx_video_h(), pt = e.gx_video_pitch(), vp = e.gx_video();
    const m = new Uint8Array(e.memory.buffer);
    const d = this.img.data;
    for (let y = 0; y < h; y++) {
      const so = vp + y * pt;
      const doff = y * w * 4;
      for (let x = 0; x < w; x++) {
        const s = so + x * 4, o = doff + x * 4;
        d[o] = m[s + 2]; d[o + 1] = m[s + 1]; d[o + 2] = m[s]; d[o + 3] = 255;
      }
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
  audio() {
    const e = this.inst.exports;
    const n = e.gx_audio_update();
    if (n <= 0) return;
    const ab = new Int16Array(e.memory.buffer);
    const ap = e.gx_audio_buf() / 2;
    const buf = this.actx.createBuffer(2, n, 44100);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    for (let i = 0; i < n; i++) { L[i] = ab[ap + i * 2] / 32768; R[i] = ab[ap + i * 2 + 1] / 32768; }
    const src = this.actx.createBufferSource();
    src.buffer = buf;
    src.connect(this.actx.destination);
    if (this.anext < this.actx.currentTime) this.anext = this.actx.currentTime + 0.02;
    src.start(this.anext);
    this.anext += n / 44100;
  }
  start() {
    if (this.running) return;
    this.running = true;
    const loop = () => { if (!this.running) return; this.frame(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
}
