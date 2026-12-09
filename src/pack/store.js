// src/pack/store.js -- IndexedDB cache: MLPK packs + save slots. Browser only.
// Packs keyed by game code (MLH1/MLF1); slots keyed slot-N::game so games
// never clobber each other. Save blobs are host.save() objects (pads + hash).
const DB_NAME = "ml-db-v1";
function openDb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open(DB_NAME, 2);
    q.onupgradeneeded = () => {
      if (!q.result.objectStoreNames.contains("packs")) q.result.createObjectStore("packs");
      if (!q.result.objectStoreNames.contains("saves")) q.result.createObjectStore("saves");
      if (!q.result.objectStoreNames.contains("roms")) q.result.createObjectStore("roms"); // v2: cached raw ROMs
    };
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
function tx(db, store, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const q = fn(t.objectStore(store));
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
function gameTag(g) {
  if (g === "MLF1") return "MLF1";
  return "MLH1";
}
export function slotKey(n, game) { return "slot-" + (n | 0) + "::" + gameTag(game); }
export async function savePack(game, packBytes, info) {
  const db = await openDb();
  await tx(db, "packs", "readwrite", (s) => s.put({ game: gameTag(game), pack: packBytes, info: info || null, savedAt: new Date().toISOString() }, gameTag(game)));
  db.close();
}
export async function saveRom(game, bytes) {
  const db = await openDb();
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  await tx(db, "roms", "readwrite", (s) => s.put({ game: gameTag(game), rom: buf, bytes: buf.length, savedAt: new Date().toISOString() }, gameTag(game)));
  db.close();
}
export async function loadRom(game) {
  const db = await openDb();
  let r = null;
  try { r = await tx(db, "roms", "readonly", (s) => s.get(gameTag(game))); } catch (e) { r = null; }
  db.close();
  if (!r || !r.rom) return null;
  return r.rom instanceof Uint8Array ? r.rom : new Uint8Array(r.rom);
}
export async function loadPack(game) {
  const db = await openDb();
  const r = await tx(db, "packs", "readonly", (s) => s.get(gameTag(game)));
  db.close();
  return r || null;
}
export async function saveSlot(n, game, data) {
  const db = await openDb();
  await tx(db, "saves", "readwrite", (s) => s.put(data, slotKey(n, game)));
  db.close();
}
export async function loadSlot(n, game) {
  const db = await openDb();
  const d = await tx(db, "saves", "readonly", (s) => s.get(slotKey(n, game)));
  db.close();
  return d || null;
}
export async function wipeAll() {
  const db = await openDb();
  await tx(db, "packs", "readwrite", (s) => s.clear());
  await tx(db, "saves", "readwrite", (s) => s.clear());
  try { await tx(db, "roms", "readwrite", (s) => s.clear()); } catch (e) {}
  db.close();
}
