// src/input/gamepad.js -- per-device Genesis pads with assignment UI data.
// Standard mapping + left-stick d-pad (deadzone 0.35) + hotplug. pollGamepad
// is pure (takes a navigator-like) so node tests prove the mapping with a
// fake Gamepad. Multiple simultaneous Bluetooth devices: each device id maps
// to port 0/1 (or -1 unassigned); the attach loop ORs each device mask into
// its assigned port bus. Default: device index 0 -> P1, 1 -> P2, rest off.
// swapAB/swapXY un-swap 8bitdo-style exchanged face buttons (both default
// false = unchanged path).
import { ML_UP, ML_DOWN, ML_LEFT, ML_RIGHT, ML_A, ML_B, ML_C, ML_START, ML_X, ML_Y, ML_Z, ML_MODE } from "./bus.js";
export const DEFAULT_PADMAP = Object.freeze({
  a: [0], b: [1], c: [2], x: [3], y: [4], z: [5],
  start: [9], mode: [8], up: [12], down: [13], left: [14], right: [15],
});
const ACTIONS = ["a", "b", "c", "x", "y", "z", "start", "mode", "up", "down", "left", "right"];
export function cleanPadmap(pm) {
  if (!pm || typeof pm !== "object") return JSON.parse(JSON.stringify(DEFAULT_PADMAP));
  const out = {};
  for (const a of ACTIONS) {
    const v = pm[a];
    if (!Array.isArray(v)) continue;
    const idx = [];
    for (const n of v) { const i = n | 0; if (i >= 0 && i < 16 && idx.indexOf(i) < 0) idx.push(i); }
    if (idx.length) out[a] = idx;
  }
  if (!out.a || !out.b) return JSON.parse(JSON.stringify(DEFAULT_PADMAP));
  for (const a of ACTIONS) if (!out[a]) out[a] = (DEFAULT_PADMAP[a] || []).slice();
  return out;
}
export function maskForButtons(pressed, map, swapAB, swapXY) {
  const p = pressed.slice();
  if (swapAB) { const t = p[0]; p[0] = p[1]; p[1] = t; }
  if (swapXY) { const t = p[2]; p[2] = p[3]; p[3] = t; }
  const has = (list) => {
    if (!Array.isArray(list)) return false;
    for (let k = 0; k < list.length; k++) if (p[((list[k] | 0) + 16) % 16]) return true;
    return false;
  };
  let m = 0;
  if (has(map.a)) m |= ML_A;
  if (has(map.b)) m |= ML_B;
  if (has(map.c)) m |= ML_C;
  if (has(map.x)) m |= ML_X;
  if (has(map.y)) m |= ML_Y;
  if (has(map.z)) m |= ML_Z;
  if (has(map.mode)) m |= ML_MODE;
  if (has(map.start)) m |= ML_START;
  if (has(map.up)) m |= ML_UP;
  if (has(map.down)) m |= ML_DOWN;
  if (has(map.left)) m |= ML_LEFT;
  if (has(map.right)) m |= ML_RIGHT;
  return m;
}
export function pollGamepad(nav, opts) {
  const o = opts || {};
  const map = (o.map && typeof o.map === "object") ? o.map : DEFAULT_PADMAP;
  let gps = null;
  try { gps = nav && nav.getGamepads ? nav.getGamepads() : null; }
  catch (e) { return []; }
  if (!gps) return [];
  const out = [];
  for (const g of gps) {
    if (!g || g.connected === false) continue;
    const pressed = new Array(16).fill(false);
    const B = (i) => !!(g.buttons && g.buttons[i] && g.buttons[i].pressed);
    for (let bi = 0; bi < 16; bi++) if (B(bi)) pressed[bi] = true;
    const ax = (i) => (g.axes && g.axes.length > i) ? g.axes[i] : 0;
    let m = maskForButtons(pressed, map, !!o.swapAB, !!o.swapXY);
    if (ax(0) < -0.35) m |= ML_LEFT;
    if (ax(0) > 0.35) m |= ML_RIGHT;
    if (ax(1) < -0.35) m |= ML_UP;
    if (ax(1) > 0.35) m |= ML_DOWN;
    out.push({ id: String(g.id || ("pad-" + out.length)), index: g.index | 0, mask: m });
  }
  return out;
}
export function defaultAssign(devices) {
  const a = {};
  for (let i = 0; i < devices.length; i++) a[devices[i].id] = i === 0 ? 0 : (i === 1 ? 1 : -1);
  return a;
}
export function attachGamepads(dualBus, opts) {
  opts = opts || {};
  const nav = opts.nav || navigator;
  let getAssign = opts.getAssign || (() => ({}));
  let running = false, raf = 0;
  const tick = () => {
    if (!running) return;
    const devs = pollGamepad(nav, opts);
    const assign = getAssign() || {};
    let m1 = 0, m2 = 0;
    for (const d of devs) {
      const port = (d.id in assign) ? assign[d.id] : (d.index === 0 ? 0 : (d.index === 1 ? 1 : -1));
      if (port === 0) m1 |= d.mask;
      else if (port === 1) m2 |= d.mask;
    }
    dualBus.p1.setSource("gamepad", m1);
    dualBus.p2.setSource("gamepad", m2);
    if (opts.onDevices) { try { opts.onDevices(devs); } catch (e) {} }
    raf = requestAnimationFrame(tick);
  };
  const onC = () => { if (!running) { running = true; raf = requestAnimationFrame(tick); } };
  const onD = () => { dualBus.p1.clearSource("gamepad"); dualBus.p2.clearSource("gamepad"); };
  window.addEventListener("gamepadconnected", onC);
  window.addEventListener("gamepaddisconnected", onD);
  running = true;
  raf = requestAnimationFrame(tick);
  return () => {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener("gamepadconnected", onC);
    window.removeEventListener("gamepaddisconnected", onD);
    dualBus.p1.clearSource("gamepad");
    dualBus.p2.clearSource("gamepad");
  };
}
