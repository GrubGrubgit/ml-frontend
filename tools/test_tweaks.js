// P4 node gate: tweaks apply/fire logic with a fake wasm export object.
import { applyTweaks, fireShot } from "../src/ui/tweaks.js";
let fails = 0;
const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + " " + n + (info ? " " + info : "")); if (!ok) fails++; };
const MAP = [
  { key: "freezeClock", label: "Freeze clock", kind: "pin", addr: 0xFFF0C0, size: 2, value: 300, min: 0, max: 999 },
  { key: "maxScore", label: "Score+1", kind: "shot", addr: 0xFFF100, size: 1, value: 5, min: 0, max: 99 },
];
function fakeEx() {
  const writes = [];
  return { writes, ml_ram_wr(a, v) { writes.push([a >>> 0, v & 255]); } };
}
{
  const ex = fakeEx();
  applyTweaks(ex, { freezeClock: true, freezeClockVal: 300 }, MAP);
  check("pin-be", JSON.stringify(ex.writes) === "[[16773313,44],[16773312,1]]", JSON.stringify(ex.writes));
}
{
  const ex = fakeEx();
  applyTweaks(ex, { freezeClock: false }, MAP);
  check("pin-off", ex.writes.length === 0);
}
{
  const ex = fakeEx();
  const ok = fireShot(ex, MAP[1], 7);
  check("shot", ok && ex.writes.length === 1 && ex.writes[0][0] === 16773376 && ex.writes[0][1] === 7);
}
{
  check("noex", applyTweaks(null, {}, MAP) === undefined);
  check("noex-shot", fireShot(null, MAP[1], 1) === false);
}
if (fails) { console.error("FAIL " + fails); process.exit(1); }
console.log("TWEAKS-OK");
