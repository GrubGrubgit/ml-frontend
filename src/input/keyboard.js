// src/input/keyboard.js -- two remappable Genesis maps onto the dual bus.
// P1: arrows (+WASD alt) d-pad, X=A Z=B C=C Enter=Start. P2: IJKL d-pad,
// U=A O=B P=C Slash=Start. Repeat ignored; blur clears (no stuck keys);
// game keys never scroll. Maps are data (persisted in prefs), validated
// against the 12 live ML mask bits.
import { ML_UP, ML_DOWN, ML_LEFT, ML_RIGHT, ML_A, ML_B, ML_C, ML_START, ML_X, ML_Y, ML_Z, ML_MODE } from "./bus.js";
export const ML_BUTTONS = Object.freeze([
  { key: "up", label: "Up", mask: ML_UP },
  { key: "down", label: "Down", mask: ML_DOWN },
  { key: "left", label: "Left", mask: ML_LEFT },
  { key: "right", label: "Right", mask: ML_RIGHT },
  { key: "a", label: "A", mask: ML_A },
  { key: "b", label: "B", mask: ML_B },
  { key: "c", label: "C", mask: ML_C },
  { key: "start", label: "Start", mask: ML_START },
  { key: "x", label: "X", mask: ML_X },
  { key: "y", label: "Y", mask: ML_Y },
  { key: "z", label: "Z", mask: ML_Z },
  { key: "mode", label: "Mode", mask: ML_MODE },
]);
export const KEYMAP_P1_DEFAULT = Object.freeze({
  ArrowUp: ML_UP, ArrowDown: ML_DOWN, ArrowLeft: ML_LEFT, ArrowRight: ML_RIGHT,
  KeyW: ML_UP, KeyS: ML_DOWN, KeyA: ML_LEFT, KeyD: ML_RIGHT,
  KeyX: ML_A, KeyZ: ML_B, KeyC: ML_C, Enter: ML_START,
  KeyQ: ML_X, KeyE: ML_Y, KeyR: ML_Z, KeyT: ML_MODE,
});
export const KEYMAP_P2_DEFAULT = Object.freeze({
  KeyI: ML_UP, KeyK: ML_DOWN, KeyJ: ML_LEFT, KeyL: ML_RIGHT,
  KeyU: ML_A, KeyO: ML_B, KeyP: ML_C, Slash: ML_START,
  KeyY: ML_X, KeyH: ML_Y, KeyN: ML_Z, KeyB: ML_MODE,
});
const LIVE = [ML_UP, ML_DOWN, ML_LEFT, ML_RIGHT, ML_A, ML_B, ML_C, ML_START, ML_X, ML_Y, ML_Z, ML_MODE];
export function cleanKeymap(km, fb) {
  if (!km || typeof km !== "object") return Object.assign({}, fb);
  const out = {};
  for (const k of Object.keys(km)) {
    if (typeof k !== "string" || !k) continue;
    const m = km[k] | 0;
    if (LIVE.indexOf(m) >= 0) out[k] = m;
  }
  return Object.keys(out).length ? out : Object.assign({}, fb);
}
export function attachKeyboardPort(padBus, getMap) {
  const down = new Set();
  const recompute = () => {
    const map = getMap();
    let m = 0;
    down.forEach((c) => { m |= map[c] || 0; });
    padBus.setSource("keyboard", m);
  };
  const kd = (e) => {
    const map = getMap();
    if (map[e.code] === undefined) return;
    if (!e.repeat) { down.add(e.code); recompute(); }
    e.preventDefault();
  };
  const ku = (e) => { if (down.delete(e.code)) recompute(); };
  const blur = () => { if (down.size > 0) { down.clear(); recompute(); } };
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  window.addEventListener("blur", blur);
  return () => {
    window.removeEventListener("keydown", kd);
    window.removeEventListener("keyup", ku);
    window.removeEventListener("blur", blur);
    padBus.clearSource("keyboard");
  };
}
export function codesForMask(map, mask) {
  return Object.keys(map).filter(function (k) { return map[k] === mask; });
}
