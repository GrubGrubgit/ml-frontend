// tools/test_rom.js -- node gate for ROM modules + games registry.
// Run: node tools/test_rom.js (needs the real hockey ROM on device).
import { readFileSync } from "fs";
import { crc32Hex } from "../src/rom/crc.js";
import { parseGenesisHeader, checksumGenesis } from "../src/rom/header.js";
import { normalizeRom } from "../src/rom/loader.js";
import { GAMES, GAME_ORDER, gameDef, gameTitle } from "../src/games.js";

const ROM_PATH = process.env.ML_ROM || "/data/data/com.termux/files/home/storage/AiAgent/mutant-league/scratch/roms/Mutant League Hockey (USA, Europe).md";

let fails = 0;
const check = (n, ok, info) => { console.log((ok ? "PASS" : "FAIL") + " " + n + (info ? " " + info : "")); if (!ok) fails++; };

// CRC32 known vector: ascii 123456789 -> cbf43926
{
  const v = crc32Hex(new Uint8Array([49, 50, 51, 52, 53, 54, 55, 56, 57]));
  check("crc-known", v === "cbf43926", v);
  check("crc-empty", crc32Hex(new Uint8Array(0)) === "00000000");
}

// games registry
{
  check("games-order", Array.isArray(GAME_ORDER) && GAME_ORDER.length === 2 && GAME_ORDER[0] === "MLH1");
  const h = gameDef("MLH1");
  check("games-hockey", h.title === "Mutant League Hockey" && h.size === 2097152 && h.wasm === "build/ml_spike.wasm");
  check("games-hockey-engines", Array.isArray(h.engines) && h.engines.indexOf("recomp") >= 0 && h.engines.indexOf("gx") >= 0);
  const f = gameDef("MLF1");
  check("games-football", f.title === "Mutant League Football" && Array.isArray(f.engines));
  check("games-fallback", gameDef("BOGUS").id === "MLH1");
  check("games-title", gameTitle("MLH1") === "Mutant League Hockey");
}

// real ROM header
{
  const rom = new Uint8Array(readFileSync(ROM_PATH));
  check("rom-size", rom.length === 2097152, String(rom.length));
  const h = parseGenesisHeader(rom);
  check("hdr-ok", h.ok === true, JSON.stringify(h.errors));
  check("hdr-magic", h.magic === "SEGA", h.magic);
  check("hdr-domestic", h.domestic.indexOf("HOCKEY") >= 0 || h.domestic.indexOf("MUTANT") >= 0, h.domestic);
  check("hdr-serial", h.serial.indexOf("T-50766") >= 0, h.serial);
  check("hdr-checksum", h.checksumOk === true, "stored=" + h.stored.toString(16) + " calc=" + h.computed.toString(16));
  check("hdr-region", h.region.indexOf("U") >= 0 || h.region.indexOf("E") >= 0 || h.region.indexOf("J") >= 0, h.region);
  check("hdr-hockey", h.isHockey === true && h.isFootball === false);
  const calc = checksumGenesis(rom);
  check("hdr-calc-match", calc === h.stored && calc === 18414, calc.toString(16));
  check("crc-rom", crc32Hex(rom) === "3529180f", crc32Hex(rom));
  const nr = normalizeRom(rom, "MLH1");
  check("norm-ok", !nr.error && nr.rom && nr.rom.length === 2097152, nr.error || nr.name);
  check("norm-name", nr.name && nr.name.indexOf("HOCKEY") >= 0, nr.name);
  const badSmall = normalizeRom(new Uint8Array(100), "MLH1");
  check("norm-small-rejects", !!badSmall.error);
  const badMagic = normalizeRom(new Uint8Array(2097152), "MLH1");
  check("norm-garbage-rejects", !!badMagic.error, badMagic.error || "");
  // football ROM under hockey select must refuse with the football message
  const fb = rom.slice();
  // domestic field is at 0x120, 48 bytes; overwrite with a football tag
  const tag = "MUTANT LEAGUE FOOTBALL";
  for (let i = 0; i < tag.length; i++) fb[288 + i] = tag.charCodeAt(i);
  const nfb = normalizeRom(fb, "MLH1");
  check("norm-football-flag", !!nfb.error && nfb.error.indexOf("FOOTBALL") >= 0, nfb.error || "");
  const npending = normalizeRom(rom, "MLF1");
  check("norm-mlf1-pending", !!npending.error && npending.error.indexOf("pending") >= 0, npending.error || "");
}

if (fails) { console.error("FAIL " + fails); process.exit(1); }
console.log("ROM-OK");
