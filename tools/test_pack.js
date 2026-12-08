// P4 node gate: MLPK build/parse/verify + byte-identical cross-check vs
// the C pack tool on the real hockey ROM. Run: node tools/test_pack.js
import { readFileSync } from "fs";
import { execFileSync } from "child_process";
import { buildMLPK, parseMLPK, verifyMLPK } from "../src/pack/mlpk.js";
const ROM_PATH = process.env.ML_ROM || "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/Mutant League Hockey (USA, Europe).md";
const PACK_TOOL = "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/pack/pack";
let fails = 0;
const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + " " + n + (info ? " " + info : "")); if (!ok) fails++; };
const synth = new Uint8Array(256);
for (let i = 0; i < 256; i++) synth[i] = (i * 7 + 3) & 255;
const pk = await buildMLPK(synth, "MLH1");
check("synth-size", pk.length === 320, String(pk.length));
const info = parseMLPK(pk);
check("synth-parse", info.game === "MLH1" && info.romSize === 256 && info.payloadSize === 256 && info.flags === 0);
check("synth-payload", info.payload.length === 256 && info.payload[7] === synth[7]);
const v = await verifyMLPK(pk);
check("synth-verify", v.payloadSha1 === v.romSha1);
{
  const bad = pk.slice();
  bad[100] ^= 1;
  let threw = false;
  try { await verifyMLPK(bad); } catch (e) { threw = true; }
  check("tamper-fails", threw);
}
{
  const bad = pk.slice();
  bad[0] = 88;
  let threw = false;
  try { parseMLPK(bad); } catch (e) { threw = e.message === "mlpk-magic"; }
  check("magic-fails", threw);
}
{
  let threw = false;
  try { await buildMLPK(synth, "XXXX"); } catch (e) { threw = e.message === "mlpk-game"; }
  check("game-fails", threw);
}
{
  const pkF = await buildMLPK(synth, "MLF1");
  check("game-mlf1", parseMLPK(pkF).game === "MLF1");
}
// real ROM cross-check vs C tool
const rom = new Uint8Array(readFileSync(ROM_PATH));
const jsPack = await buildMLPK(rom, "MLH1");
try {
  execFileSync(PACK_TOOL, ["build", ROM_PATH, "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/mlpk_c_tool.bin", "--game", "MLH1"]); 
  const cPack = new Uint8Array(readFileSync("/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/mlpk_c_tool.bin"));
  let same = cPack.length === jsPack.length;
  if (same) for (let i = 0; i < cPack.length; i++) if (cPack[i] !== jsPack[i]) { same = false; break; }
  check("c-tool-identical", same, "c=" + cPack.length);
} catch (e) { check("c-tool-identical", false, String(e).slice(0, 80)); }
check("real-size", jsPack.length === 64 + 2097152, String(jsPack.length));
const rinfo = parseMLPK(jsPack);
check("real-parse", rinfo.game === "MLH1" && rinfo.romSize === 2097152);
const rv = await verifyMLPK(jsPack);
check("real-verify", rv.payloadSha1.length === 40);
console.log("INFO real-sha1=" + rv.payloadSha1);
if (fails) { console.error("FAIL " + fails); process.exit(1); }
console.log("PACK-OK");
