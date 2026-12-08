// P4 node gate: movie encode/decode roundtrip (pure, no wasm/IDB).
import { encodePads, decodePads, encodePads2, decodePads2, makeMovie, parseMovie } from "../src/input/movie.js";
let fails = 0;
const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + " " + n + (info ? " " + info : "")); if (!ok) fails++; };
const pairs = [[128, 0], [128, 0], [8, 0], [8 | 32, 0], [0, 128], [0, 0]];
const b64 = encodePads(pairs);
check("encode-len", b64.length === 16, b64);
const back = decodePads(b64);
check("roundtrip", JSON.stringify(back) === JSON.stringify(pairs));
const mv = makeMovie(pairs, "MLH1", "abc");
check("movie-shape", mv.app === "ml-movie" && mv.frame === 6 && mv.anchorHash === "abc");
const pm = parseMovie(mv);
check("movie-parse", pm.frame === 6 && JSON.stringify(pm.pairs) === JSON.stringify(pairs));
try { parseMovie({ app: "bm-movie", v: 1, frame: 1, pads: "AA==" }); check("movie-fmt", false); }
catch (e) { check("movie-fmt", true); }
try { decodePads("ABCD"); check("movie-odd", false); }
catch (e) { check("movie-odd", true); }
// v2 12-bit movies + v1 compat
{
  const p12 = [[256 | 128, 2048], [512 | 8, 1024 | 32], [4095, 4095], [0, 0]];
  const b2 = encodePads2(p12);
  check("encode2-len", b2.length === 24, b2);
  check("roundtrip2", JSON.stringify(decodePads2(b2)) === JSON.stringify(p12));
  const m2 = makeMovie(p12, "MLH1", null);
  check("movie-v2", m2.v === 2 && m2.frame === 4);
  const q2 = parseMovie(m2);
  check("movie-parse2", JSON.stringify(q2.pairs) === JSON.stringify(p12));
  const m1 = { app: "ml-movie", v: 1, game: "MLH1", frame: 6, anchorHash: "abc", pads: b64 };
  const q1 = parseMovie(m1);
  check("movie-v1compat", q1.frame === 6 && q1.pairs.length === 6);
  try { decodePads2("ABCD"); check("movie-odd2", false); }
  catch (e) { check("movie-odd2", true); }
}
if (fails) { console.error("FAIL " + fails); process.exit(1); }
console.log("MOVIE-OK");
