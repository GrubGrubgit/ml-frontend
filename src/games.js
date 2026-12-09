// src/games.js -- multi-game registry (mirrors the NES-project pattern).
// The app NEVER ships a ROM: each game names its engine wasm + IDB
// namespaces; the user supplies each ROM via the in-page picker and it is
// cached per-game in the browser. Hockey ships first (recomp wasm +
// GX interpretive core); football follows as second core per owner order.
export const GAMES = {
  MLH1: { id: "MLH1", title: "Mutant League Hockey", short: "HOCKEY", wasm: "build/ml_spike.wasm", prefix: "mlh1", size: 2097152, engines: ["recomp", "gx"], editor: false },
  MLF1: { id: "MLF1", title: "Mutant League Football", short: "FOOTBALL", wasm: null, prefix: "mlf1", size: 1048576, engines: [], editor: false }
};
export const GAME_ORDER = ["MLH1", "MLF1"];
export function gameDef(id) { return GAMES[id] || GAMES.MLH1; }
export function gameTitle(id) { return gameDef(id).title; }
