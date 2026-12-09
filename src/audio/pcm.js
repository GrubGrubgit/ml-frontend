// src/audio/pcm.js -- realtime raw-PCM lifecycle (mirrors the NES-project
// PcmPlayer shape: unlock/pushSamples/reset/volume/mute/stats).
// The wasm synth emits 735 mono int16 @44100 per video frame; this posts
// float blocks to the ml-pcm-voice worklet FIFO (linear resample to the
// device rate, x0.9 headroom + clamp, same mastering as the old path).
const SRC_RATE = 44100;
const HEADROOM = 0.9;
export class PcmPlayer {
  constructor() {
    this.ctx = null; this.node = null; this.gain = null;
    this.volume = 0.8; this.muted = false;
    this.pushed = 0; this.lastFed = -1;
    this.totalOut = 0; this.t0 = -1;
  }
  async unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") await this.ctx.resume(); return this.ctx.sampleRate; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error("no-webaudio");
    this.ctx = new AC();
    await this.ctx.audioWorklet.addModule(new URL("./pcm-worklet.js", import.meta.url));
    this.gain = this.ctx.createGain();
    this.gain.gain.value = this.muted ? 0 : this.volume;
    this.node = new AudioWorkletNode(this.ctx, "ml-pcm-voice");
    this.node.connect(this.gain);
    this.gain.connect(this.ctx.destination);
    if (this.ctx.state === "suspended") await this.ctx.resume();
    return this.ctx.sampleRate;
  }
  get ready() { return !!this.node; }
  pushSamples(f, i16) {
    if (!this.node) throw new Error("audio-locked");
    const dst = this.ctx.sampleRate || SRC_RATE;
    let out;
    if (dst === SRC_RATE) {
      out = new Float32Array(i16.length);
      for (let i = 0; i < i16.length; i++) {
        let v = (i16[i] / 32768) * HEADROOM;
        out[i] = v > 1 ? 1 : (v < -1 ? -1 : v);
      }
    } else {
      const ratio = dst / SRC_RATE;
      const n = Math.max(1, Math.round(i16.length * ratio));
      out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const pos = i / ratio;
        const i0 = Math.floor(pos), fr = pos - i0;
        const va = (i16[i0] || 0) / 32768;
        const vb = (i0 + 1 < i16.length) ? i16[i0 + 1] / 32768 : va;
        let v = (va + (vb - va) * fr) * HEADROOM;
        out[i] = v > 1 ? 1 : (v < -1 ? -1 : v);
      }
    }
    this.node.port.postMessage({ t: "samples", f: f, b: out });
    this.pushed = f;
    this.totalOut += out.length;
    if (this.t0 < 0) { try { this.t0 = this.ctx.currentTime; } catch (e) { this.t0 = 0; } }
  }
  reset() {
    this.pushed = 0; this.lastFed = -1; this.totalOut = 0; this.t0 = -1;
    if (this.node) { try { this.node.port.postMessage({ t: "reset" }); } catch (e) {} }
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.gain && !this.muted) this.gain.gain.value = this.volume;
    return this.volume;
  }
  setMuted(m) {
    this.muted = !!m;
    if (this.gain) this.gain.gain.value = this.muted ? 0 : this.volume;
    return this.muted;
  }
  stats() {
    return {
      ready: !!this.ctx, sampleRate: this.ctx ? this.ctx.sampleRate : 0,
      pushed: this.pushed, volume: this.volume, muted: this.muted,
      time: this.ctx ? this.ctx.currentTime : 0
    };
  }
  async workletStats() {
    if (!this.node) return { fed: -1, fifo: 0, gaps: 0 };
    const got = await new Promise((res) => {
      const h = (e) => {
        if (e.data && e.data.t === "stats") {
          this.node.port.removeEventListener("message", h);
          res(e.data);
        }
      };
      this.node.port.addEventListener("message", h);
      this.node.port.start();
      this.node.port.postMessage({ t: "stats" });
    });
    return got;
  }
}
