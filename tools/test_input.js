// P3 node gate: pure unit tests for input mapping + prefs (no wasm, no DOM).
// Run: node tools/test_input.js
import { PadBus, DualPadBus, mlToT0T1, mlToExtra, ML_UP, ML_DOWN, ML_LEFT, ML_RIGHT, ML_A, ML_B, ML_C, ML_START, ML_X, ML_Y, ML_Z, ML_MODE, ML_LIVE_MASK } from "../src/input/bus.js";
import { cleanKeymap, KEYMAP_P1_DEFAULT, KEYMAP_P2_DEFAULT } from "../src/input/keyboard.js";
import { pollGamepad, maskForButtons, cleanPadmap, DEFAULT_PADMAP } from "../src/input/gamepad.js";
let fails = 0;
const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + " " + n + (info ? " " + info : "")); if (!ok) fails++; };
// bus OR semantics
{
  const b = new PadBus();
  b.setSource("keyboard", ML_UP | ML_A);
  b.setSource("touch", ML_LEFT);
  check("bus-or", b.getMask() === (ML_UP | ML_A | ML_LEFT), b.getMask().toString(16));
  b.clearSource("touch");
  check("bus-clear", b.getMask() === (ML_UP | ML_A));
  let seen = [];
  const off = b.onChange((m) => seen.push(m));
  b.setSource("agent", ML_START);
  check("bus-sub", seen.length === 1 && seen[0] === (ML_UP | ML_A | ML_START));
  off();
  b.setSource("agent", 0);
  check("bus-unsub", seen.length === 1);
  try { b.setSource("bogus", 1); check("bus-badname", false); } catch (e) { check("bus-badname", true); }
}
// dual ports independent
{
  const d = new DualPadBus();
  d.p1.setSource("keyboard", ML_START);
  d.p2.setSource("keyboard", ML_A);
  const m = d.masks();
  check("dual-ports", m[0] === ML_START && m[1] === ML_A, JSON.stringify(m));
}
// t0t1 encoding matches replay add_btn convention AND BlastEm io.c
// button_defs (U/D asserted in BOTH TH phases - the game reads U/D
// solely from TH1, so t1 must carry bits 0/1 or U/D die in the browser).
{
  const t = mlToT0T1(ML_UP | ML_DOWN | ML_A | ML_START);
  const u = mlToT0T1(ML_LEFT | ML_RIGHT | ML_B | ML_C);
  check("t0t1-p1", t[0] === 0x33 && t[1] === 0x03, JSON.stringify(t));
  check("t0t1-p2", u[0] === 0 && u[1] === 0x3C, JSON.stringify(u));
  check("t0t1-start", JSON.stringify(mlToT0T1(ML_START)) === "[32,0]");
  check("t0t1-mask", JSON.stringify(mlToT0T1(4095)) === "[51,63]");
  check("t0t1-up", JSON.stringify(mlToT0T1(ML_UP)) === "[1,1]");
  check("t0t1-down", JSON.stringify(mlToT0T1(ML_DOWN)) === "[2,2]");
}
// keymap clean
{
  check("kb-default", KEYMAP_P1_DEFAULT.Enter === ML_START && KEYMAP_P2_DEFAULT.Slash === ML_START);
  const c = cleanKeymap({ Enter: 128, KeyX: 9999, "": 1, Foo: 16 }, KEYMAP_P1_DEFAULT);
  check("kb-clean", c.Enter === 128 && c.Foo === 16 && !("KeyX" in c));
  check("kb-fallback", cleanKeymap(null, KEYMAP_P1_DEFAULT).Enter === ML_START);
}
// gamepad poll with fake navigator
{
  const fake = { getGamepads: () => [{ connected: true, id: "pad0", index: 0, buttons: [{ pressed: true }].concat(new Array(15).fill({ pressed: false })), axes: [0, 0] }] };
  const devs = pollGamepad(fake, {});
  check("pad-poll", devs.length === 1 && devs[0].mask === ML_A, JSON.stringify(devs));
  const fake2 = { getGamepads: () => [{ connected: true, id: "s", index: 0, buttons: new Array(16).fill({ pressed: false }), axes: [-0.9, 0.8] }] };
  const d2 = pollGamepad(fake2, {});
  check("pad-stick", d2[0].mask === (ML_LEFT | ML_DOWN), d2[0].mask.toString(16));
  check("pad-nonav", pollGamepad(null, {}).length === 0);
  const m = maskForButtons([true, false, true, false, false, false, false, false, false, true, false, false, true, false, false, false], DEFAULT_PADMAP, false, false);
  check("pad-map", m === (ML_A | ML_C | ML_START | ML_UP), m.toString(16));
  const ms = maskForButtons([false, true, false, false, false, false, false, false, false, false, false, false, false, false, false, false], DEFAULT_PADMAP, true, false);
  check("pad-swapAB", ms === ML_A);
  check("padmap-clean", cleanPadmap({ a: [0], b: [99] }).b.length > 0);
}
// 6-button live path
{
  check("live12", ML_LIVE_MASK === 4095);
  check("extra-x", mlToExtra(ML_X) === 4);
  check("extra-y", mlToExtra(ML_Y) === 2);
  check("extra-z", mlToExtra(ML_Z) === 1);
  check("extra-mode", mlToExtra(ML_MODE) === 8);
  check("extra-all", mlToExtra(ML_X | ML_Y | ML_Z | ML_MODE) === 15);
  check("extra-base0", mlToExtra(ML_A | ML_START) === 0);
  check("kb-x", KEYMAP_P1_DEFAULT.KeyQ === ML_X && KEYMAP_P2_DEFAULT.KeyY === ML_X);
  check("kb-ymode", KEYMAP_P1_DEFAULT.KeyT === ML_MODE && KEYMAP_P2_DEFAULT.KeyB === ML_MODE);
  const mx = maskForButtons([false, false, false, true, true, true, false, false, true, false, false, false, false, false, false, false], DEFAULT_PADMAP, false, false);
  check("pad-xyzmode", mx === (ML_X | ML_Y | ML_Z | ML_MODE), mx.toString(16));
}
if (fails) { console.error("FAIL " + fails); process.exit(1); }
console.log("INPUT-OK");
