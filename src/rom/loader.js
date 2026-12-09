// src/rom/loader.js -- Genesis ROM normalize + validate (pure, no DOM, no I/O).
// Bytes = whole .md/.bin/.gen file as read from disk/picker. Handles the
// three layouts seen in the wild: raw, 512B header-prefixed, byteswapped
// (ESAG), and SMD-interleaved. Validation uses parseGenesisHeader so the
// SEGA magic, domestic name, serial, checksum and region all come from one
// place. Per-game gating comes from the games registry.
import { parseGenesisHeader } from "./header.js";
import { gameDef } from "../games.js";

function romAscii(b, off, len) {
  var s = "";
  for (var i = 0; i < len; i++) {
    var c = b[off + i];
    s += (c >= 32 && c < 127) ? String.fromCharCode(c) : "?";
  }
  return s;
}

function romMagic(b) {
  if (!b || b.length < 260) return "";
  return romAscii(b, 256, 4);
}

export function normalizeRom(bytes, gameId) {
  var game = gameId || "MLH1";
  var def = gameDef(game);
  var wantSize = def && def.size ? def.size : 2097152;
  if (!(bytes instanceof Uint8Array) || bytes.length < 1048576) {
    var got = bytes ? bytes.length : 0;
    return { error: "bad ROM file (" + got + " bytes) - need the full .md/.bin/.gen (hockey is 2097152 bytes)" };
  }
  var b = bytes;
  if (romMagic(b) !== "SEGA" && b.length % 16384 === 512) b = b.slice(512);
  if (romMagic(b) === "ESAG") {
    var sw = new Uint8Array(b.length);
    for (var i = 0; i + 1 < b.length; i += 2) { sw[i] = b[i + 1]; sw[i + 1] = b[i]; }
    if (b.length % 2) sw[b.length - 1] = b[b.length - 1];
    b = sw;
  }
  if (romMagic(b) !== "SEGA" && b.length >= 16384 && b[128] === 83 && b[129] === 71 && b[8320] === 69 && b[8321] === 65) {
    var nb = new Uint8Array(b.length - (b.length % 16384));
    for (var blk = 0; blk + 16384 <= b.length; blk += 16384) {
      for (var k = 0; k < 8192; k++) { nb[blk + 2 * k] = b[blk + k]; nb[blk + 2 * k + 1] = b[blk + 8192 + k]; }
    }
    b = nb;
  }
  var h = parseGenesisHeader(b);
  if (!h.ok) {
    var why = h.errors && h.errors.length ? h.errors.join(",") : "bad-header";
    if (why.indexOf("bad-magic") >= 0) {
      return { error: "not a Genesis ROM (no SEGA header at 0x100) - re-dump or re-download the .md file" };
    }
    return { error: "not a Genesis ROM (" + why + ")" };
  }
  var name = (h.domestic || "").trim();
  if (game === "MLH1" && h.isFootball) {
    return { error: "that is MUTANT LEAGUE FOOTBALL but Hockey is selected - pick the HOCKEY rom (or switch game)" };
  }
  if (game !== "MLH1") {
    return { error: "football core pending (second core follows hockey ship)" };
  }
  if (!h.isHockey) {
    return { error: "ROM says " + name + " - not Mutant League Hockey" };
  }
  if (b.length !== wantSize) {
    // Accept larger dumps (overdumps) but refuse short ones; the engine
    // needs the full 2MB image.
    if (b.length < wantSize) {
      return { error: "bad ROM file (" + b.length + " bytes) - need the full .md/.bin/.gen (hockey is 2097152 bytes)" };
    }
  }
  return { rom: b, name: name, header: h };
}
