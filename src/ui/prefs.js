// src/ui/prefs.js -- ML shell preferences, persisted in localStorage.
// Scale/filter/volume/muted/touch/keymaps/padmap/device-assignment survive
// reload. Engine saves live in IDB (P4 slots); these are shell-only.
import { KEYMAP_P1_DEFAULT, KEYMAP_P2_DEFAULT, cleanKeymap } from "../input/keyboard.js";
import { DEFAULT_PADMAP, cleanPadmap } from "../input/gamepad.js";
const KEY = "ml-prefs-v1";
export const PREF_DEFAULTS = Object.freeze({
  scale: "integer", filter: "nearest", volume: 0.8, muted: false,
  touch: true, touchSize: 1, touchOpacity: 1,
  keymap1: null, keymap2: null, padmap: null,
  swapAB: false, swapXY: false, assign: {}, slot: 1,
});
const SCALES = ["integer", "fit", "fill", "stretch"];
const FILTERS = ["nearest", "bilinear"];
export function loadPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { p = {}; }
  const out = Object.assign({}, PREF_DEFAULTS, p);
  if (SCALES.indexOf(out.scale) < 0) out.scale = "integer";
  if (FILTERS.indexOf(out.filter) < 0) out.filter = "nearest";
  out.volume = Math.max(0, Math.min(1, Number(out.volume)));
  if (!isFinite(out.volume)) out.volume = 0.8;
  out.muted = !!out.muted;
  out.touch = out.touch !== false;
  out.touchSize = Math.max(0.5, Math.min(2, Number(out.touchSize)));
  if (!isFinite(out.touchSize)) out.touchSize = 1;
  out.touchOpacity = Math.max(0.2, Math.min(1, Number(out.touchOpacity)));
  if (!isFinite(out.touchOpacity)) out.touchOpacity = 1;
  out.slot = Math.max(1, Math.min(4, parseInt(out.slot, 10) || 1));
  out.keymap1 = cleanKeymap(out.keymap1, KEYMAP_P1_DEFAULT);
  out.keymap2 = cleanKeymap(out.keymap2, KEYMAP_P2_DEFAULT);
  out.padmap = cleanPadmap(out.padmap);
  out.swapAB = !!out.swapAB;
  out.swapXY = !!out.swapXY;
  if (!out.assign || typeof out.assign !== "object") out.assign = {};
  return out;
}
export function savePrefs(p) {
  const clean = {
    scale: SCALES.indexOf(p.scale) >= 0 ? p.scale : "integer",
    filter: FILTERS.indexOf(p.filter) >= 0 ? p.filter : "nearest",
    volume: Math.max(0, Math.min(1, Number(p.volume) || 0)),
    muted: !!p.muted,
    touch: p.touch !== false,
    touchSize: isFinite(Number(p.touchSize)) ? Math.max(0.5, Math.min(2, Number(p.touchSize))) : 1,
    touchOpacity: isFinite(Number(p.touchOpacity)) ? Math.max(0.2, Math.min(1, Number(p.touchOpacity))) : 1,
    slot: Math.max(1, Math.min(4, parseInt(p.slot, 10) || 1)),
    keymap1: cleanKeymap(p.keymap1, KEYMAP_P1_DEFAULT),
    keymap2: cleanKeymap(p.keymap2, KEYMAP_P2_DEFAULT),
    padmap: cleanPadmap(p.padmap),
    swapAB: !!p.swapAB,
    swapXY: !!p.swapXY,
    assign: (p.assign && typeof p.assign === "object") ? p.assign : {},
  };
  try { localStorage.setItem(KEY, JSON.stringify(clean)); } catch (e) {}
  return clean;
}
