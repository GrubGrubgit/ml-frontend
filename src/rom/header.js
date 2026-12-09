// src/rom/header.js -- Genesis ROM header parse + checksum verify.
// Pure: no DOM, no I/O, never throws. Bytes = whole .md/.bin image
// AFTER deinterleave/un-byteswap/header-strip (see normalizeRom).
// Layout: 0x100 system[16], 0x120 domestic[48], 0x150 overseas[48],
// 0x180 serial[14], 0x18E checksum BE word = sum of BE words over
// [0x200, end) mod 0x10000, 0x1F0 region[3].
function ascii(bytes, off, len) {
  let s = "";
  for (let i = 0; i < len; i++) {
    const c = bytes[off + i];
    s += (c >= 32 && c < 127) ? String.fromCharCode(c) : "?";
  }
  return s;
}
export function checksumGenesis(bytes) {
  let s = 0;
  for (let i = 0x200; i + 1 < bytes.length; i += 2) s = (s + ((bytes[i] << 8) | bytes[i + 1])) >>> 0;
  return s & 0xFFFF;
}
export function parseGenesisHeader(bytes) {
  const errors = [];
  const warnings = [];
  if (!(bytes instanceof Uint8Array)) errors.push("not-bytes");
  if (!bytes || bytes.length < 512) { errors.push("too-short"); return { ok: false, errors, warnings }; }
  const magic = ascii(bytes, 0x100, 4);
  if (magic !== "SEGA") errors.push("bad-magic:" + magic);
  const system = ascii(bytes, 0x100, 16).trim();
  const domestic = ascii(bytes, 0x120, 48).trim();
  const overseas = ascii(bytes, 0x150, 48).trim();
  const serial = ascii(bytes, 0x180, 14).trim();
  const stored = (bytes[0x18E] << 8) | bytes[0x18F];
  const computed = checksumGenesis(bytes);
  if (computed !== stored) warnings.push("checksum-mismatch:stored=" + stored.toString(16) + ",calc=" + computed.toString(16));
  const region = ascii(bytes, 0x1F0, 3);
  return {
    ok: errors.length === 0, errors, warnings,
    magic, system, domestic, overseas, serial,
    stored, computed, checksumOk: computed === stored, region,
    isHockey: domestic.indexOf("HOCKEY") >= 0 || domestic.indexOf("MUTANT") >= 0,
    isFootball: domestic.indexOf("FOOTBALL") >= 0
  };
}
