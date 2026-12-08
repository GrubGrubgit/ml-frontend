// P4 node gate: movie encode/decode roundtrip (pure, no wasm/IDB).
import { encodePads, decodePads, makeMovie, parseMovie } from "../src/input/movie.js";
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
if (fails) { console.error("FAIL " + fails); process.exit(1); }
console.log("MOVIE-OK");
