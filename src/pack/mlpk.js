// src/pack/mlpk.js -- MLPK v1 in-page: build/parse/verify (pack/PACK.md).
// 64B big-endian header (MLPK, v1, header_len 64, game_code, rom_size,
// rom_sha1, payload_size, payload_sha1, flags 0) + full-image payload.
// SHA-1 via globalThis.crypto.subtle (browser + node 26); game_code is
// explicit (MLH1/MLF1), never autodetected. Deterministic: same ROM +
// game_code give byte-identical packs (cross-checked vs the C tool).
export const MLPK_MAGIC = "MLPK";
export const MLPK_VERSION = 1;
export const MLPK_HEADER_LEN = 64;
export const MLPK_GAME_MLH = "MLH1";
export const MLPK_GAME_MLF = "MLF1";
function be32(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
function be16(v) { return [(v >>> 8) & 255, v & 255]; }
async function sha1hex(bytes) {
  const d = await globalThis.crypto.subtle.digest("SHA-1", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha1bytes(bytes) {
  const d = await globalThis.crypto.subtle.digest("SHA-1", bytes);
  return new Uint8Array(d);
}
function ascii4(s) {
  if (typeof s !== "string" || s.length !== 4) throw new Error("mlpk-game");
  const o = [];
  for (let i = 0; i < 4; i++) { const c = s.charCodeAt(i); if (c < 32 || c > 126) throw new Error("mlpk-game"); o.push(c); }
  return o;
}
export async function buildMLPK(romBytes, gameCode) {
  const rom = romBytes instanceof Uint8Array ? romBytes : new Uint8Array(romBytes);
  if (!rom.length) throw new Error("mlpk-empty");
  if (gameCode !== MLPK_GAME_MLH && gameCode !== MLPK_GAME_MLF) throw new Error("mlpk-game");
  const hh = await sha1bytes(rom);
  const out = new Uint8Array(64 + rom.length);
  out.set([77, 76, 80, 75], 0);
  out.set(be16(1), 4);
  out.set(be16(64), 6);
  out.set(ascii4(gameCode), 8);
  out.set(be32(rom.length), 12);
  out.set(hh, 16);
  out.set(be32(rom.length), 36);
  out.set(hh, 40);
  out.set(be32(0), 60);
  out.set(rom, 64);
  return out;
}
export function parseMLPK(packBytes) {
  const p = packBytes instanceof Uint8Array ? packBytes : new Uint8Array(packBytes);
  if (p.length < 64) throw new Error("mlpk-short");
  const magic = String.fromCharCode(p[0], p[1], p[2], p[3]);
  if (magic !== MLPK_MAGIC) throw new Error("mlpk-magic");
  const ver = (p[4] << 8) | p[5];
  if (ver !== 1) throw new Error("mlpk-version");
  const hlen = (p[6] << 8) | p[7];
  if (hlen !== 64) throw new Error("mlpk-header");
  const game = String.fromCharCode(p[8], p[9], p[10], p[11]);
  if (game !== MLPK_GAME_MLH && game !== MLPK_GAME_MLF) throw new Error("mlpk-game");
  const rsize = ((p[12] * 16777216) + (p[13] << 16) + (p[14] << 8) + p[15]) >>> 0;
  const psize = ((p[36] * 16777216) + (p[37] << 16) + (p[38] << 8) + p[39]) >>> 0;
  const flags = ((p[60] * 16777216) + (p[61] << 16) + (p[62] << 8) + p[63]) >>> 0;
  if (flags !== 0 || rsize !== psize) throw new Error("mlpk-v1");
  if (p.length !== 64 + psize) throw new Error("mlpk-size");
  return {
    game, romSize: rsize, payloadSize: psize, flags,
    romSha1: [...p.slice(16, 36)].map((b) => b.toString(16).padStart(2, "0")).join(""),
    payloadSha1: [...p.slice(40, 60)].map((b) => b.toString(16).padStart(2, "0")).join(""),
    payload: p.slice(64),
  };
}
export async function verifyMLPK(packBytes) {
  const info = parseMLPK(packBytes);
  if (info.romSha1 !== info.payloadSha1) throw new Error("mlpk-v1");
  const hh = await sha1hex(info.payload);
  if (hh !== info.payloadSha1) throw new Error("mlpk-hash");
  return info;
}
