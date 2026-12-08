// src/cheats/hockey.js -- verified Mutant League Hockey RAM map.
// Every entry below is verified: node pin-probe (300f scripted run, pin to
// frame-0 value) shows a deterministic trajectory change recorded in the
// device CURRENT_TASK.md P4 entry. Unverified candidates stay in comments.
// Verified 2026-12-08 (device ramdiff series, start-490 path):
// - FFDB24 (byte): pin diverges frame 1, 187/300 frames differ. L2 fade
//   state (title fade path); freezing it alters fade/state progression.
//   Neighbor FFDB25 pinned: zero effect (0/300), so size 1 is exact.
// - FFD924 (word): zero effect in this window (0/300). NOT mapped.
// Candidates (real effect, semantics UNKNOWN - do NOT ship):
// - FFF0C0 (word): pin diverges frame 62, 238/300 differ. FFF0xx block
//   holds per-phase game state (012C->0001->000C->0069 across ~720/780/1140
//   phase changes); needs phase context (screenshots) to name. Recipe in
//   device CURRENT_TASK.md: ramdiff + VDM dumps, render phases, watch
//   faceoff/play/whistle transitions per address.
// Linear anchors (no cheat value, useful for future RE):
// - FFCA58/FFCA4C/FFC9FE words == frame+1 (slope +1.000, r2 1.0).
// - FFEB4C/76/A0/CA words deplete -0.467/frame (4 mirrored copies).
export const HOCKEY_MAP = [
  { key: "freezeFade", label: "Freeze fade/state (FFDB24)", kind: "pin", addr: 0xFFDB24, size: 1, value: 0, min: 0, max: 255 },
];
export const HOCKEY_STATE = { freezeFade: false };
