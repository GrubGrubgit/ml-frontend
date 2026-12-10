// src/input/bus.js -- TWO Genesis pad buses (P1/P2), one concern per file.
// Each port ORs its named sources (keyboard/touch/gamepad/agent/per-device
// gamepad slices); engine step reads both masks, so devices combine instead
// of fighting. 12-bit ML mask: bit0 Up, bit1 Down, bit2 Left, bit3 Right,
// bit4 A, bit5 B, bit6 C, bit7 Start, bit8 X, bit9 Y, bit10 Z, bit11 Mode.
// All 12 are live: base phases carry U/D/L/R/A/B/C/Start and the 6-button
// extended TH-dance phase carries X/Y/Z/Mode (engine/runtime.h pump_pad_rd,
// fork-exact vs BlastEm io.c IO_GAMEPAD6; hockey is a 3-button game so the
// game never queries the extra phase, but the path is live end to end).: the lift pad model (engine/runtime.h pump_pad_rd)
// delivers the 3-button base phases; extended TH-dance reads return fixed
// values, so X/Y/Z/Mode bits are reserved 0 (recorded deviation, SPEC P3).
// (t0,t1) latch bytes for pump_pad_set: t0 = Up01/Down02/A10/Start20,
// t1 = Up01/Down02/Left04/Right08/B10/C20 (BlastEm io.c button_defs:
// U/D asserted in BOTH phases; matches replay add_btn encoding). The game
// reads Up/Down solely from the TH1 phase, so omitting them from t1
// kills U/D while L/R/A/B/C/Start keep working.
export const ML_UP = 1, ML_DOWN = 2, ML_LEFT = 4, ML_RIGHT = 8;
export const ML_A = 16, ML_B = 32, ML_C = 64, ML_START = 128;
export const ML_X = 256, ML_Y = 512, ML_Z = 1024, ML_MODE = 2048;
export const ML_LIVE_MASK = 4095;
export function mlToExtra(m) {
  m &= ML_LIVE_MASK;
  let e = 0;
  if (m & ML_Z) e |= 1;
  if (m & ML_Y) e |= 2;
  if (m & ML_X) e |= 4;
  if (m & ML_MODE) e |= 8;
  return e;
}
export function mlToT0T1(m) {
  m &= ML_LIVE_MASK;
  let t0 = 0, t1 = 0;
  if (m & ML_UP) { t0 |= 1; t1 |= 1; }
  if (m & ML_DOWN) { t0 |= 2; t1 |= 2; }
  if (m & ML_A) t0 |= 16;
  if (m & ML_START) t0 |= 32;
  if (m & ML_LEFT) t1 |= 4;
  if (m & ML_RIGHT) t1 |= 8;
  if (m & ML_B) t1 |= 16;
  if (m & ML_C) t1 |= 32;
  return [t0, t1];
}
export class PadBus {
  constructor() {
    this.src = { keyboard: 0, touch: 0, gamepad: 0, agent: 0 };
    this.mask = 0;
    this.subs = [];
  }
  setSource(name, m) {
    if (!(name in this.src)) throw new Error("pad-source:" + name);
    m &= 4095;
    if (this.src[name] === m) return this.mask;
    this.src[name] = m;
    const nm = this.src.keyboard | this.src.touch | this.src.gamepad | this.src.agent;
    if (nm !== this.mask) {
      this.mask = nm;
      const subs = this.subs.slice();
      for (let i = 0; i < subs.length; i++) subs[i](nm);
    }
    return this.mask;
  }
  getMask() { return this.mask; }
  clearSource(name) { return this.setSource(name, 0); }
  onChange(fn) {
    this.subs.push(fn);
    return () => { const i = this.subs.indexOf(fn); if (i >= 0) this.subs.splice(i, 1); };
  }
}
export class DualPadBus {
  constructor() { this.p1 = new PadBus(); this.p2 = new PadBus(); }
  masks() { return [this.p1.getMask() & ML_LIVE_MASK, this.p2.getMask() & ML_LIVE_MASK]; }
}
