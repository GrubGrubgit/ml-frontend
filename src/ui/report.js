// src/ui/report.js -- one-tap bug reports: deterministic movie + full RAM
// snap + shell log tail + trap name (wasm port). Everything needed to
// reproduce and name a crash, with zero manual steps from the player:
// traps auto-save on first hit, freezes save on Report tap.
// Ported from NES ports (def7cmrvqe frontend/src/ui/report.js): same
// play -> trap -> report -> regen loop, ML movie/snap formats.
import { makeMovie, downloadJson } from "../input/movie.js";
function b64bytes(u8) {
  var s = "";
  for (var i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return btoa(s);
}
export function formatTrapBanner(ti, frame, engine) {
  var nm = ti && ti.name ? String(ti.name) : "raw-crash";
  var vv = ti && typeof ti.val === "number" ? ti.val : 0;
  var hex = ("0000" + (vv & 0xFFFF).toString(16)).slice(-4).toUpperCase();
  return "TRAP " + nm + " val=$" + hex + " f=" + frame + " engine=" + engine;
}
export async function buildBugReport(host, engineName, game, getRomId, tail, why) {
  var pads = host.padLog.slice(0, host.frame());
  var rom = "unknown";
  try { var id = await getRomId(); if (id) rom = String(id); } catch (e) {}
  var m = makeMovie(pads, game, host.curHash != null ? String(host.curHash) : null);
  var snapB64 = "";
  try {
    var ex = host.inst && host.inst.exports;
    if (ex && ex.ml_mem_ptr) {
      var mem = new Uint8Array(ex.memory.buffer);
      var base = ex.ml_mem_ptr() >>> 0;
      snapB64 = b64bytes(mem.slice(base + 0xFF0000, base + 0xFF0000 + 65536));
    }
  } catch (e2) {}
  var trap = null;
  try { trap = host.trapInfo ? host.trapInfo() : null; } catch (e3) {}
  return { app: "ml-bugreport", v: 1, engine: engineName || "wasm", game: game, frame: host.frame(), why: why, trap: trap, rom: rom, movie: m, snap: snapB64, log: tail.slice(-60) };
}
export async function saveBugReport(r, fname) { return downloadJson(r, fname); }
export async function autoTrapReport(host, engineName, game, getRomId, tail, log) {
  var ti = null;
  try { ti = host.trapInfo ? host.trapInfo() : null; } catch (e) {}
  if (!ti) return;
  var key = host.frame() + ":" + ti.name + ":" + ti.val;
  if (typeof window !== "undefined" && window.__mlLastTrapKey === key) return;
  if (typeof window !== "undefined") window.__mlLastTrapKey = key;
  try {
    var r = await buildBugReport(host, engineName, game, getRomId, tail, "auto-trap");
    var dl = await saveBugReport(r, "mlbug-f" + r.frame + "-" + (ti.name || "trap") + ".json");
    log("bugreport f=" + r.frame + " trap=" + (ti.name || "?") + " val=" + ti.val + " via " + dl.via);
  } catch (e2) { log("bugreport err " + String((e2 && e2.message) || e2).slice(0, 80)); }
}
export async function autoFaultReport(host, engineName, game, getRomId, tail, log, errMsg) {
  try {
    var r = await buildBugReport(host, engineName, game, getRomId, tail, "auto-fault: " + String(errMsg || "?").slice(0, 120));
    var dl = await saveBugReport(r, "mlbug-f" + r.frame + "-fault.json");
    log("bugreport f=" + r.frame + " fault=" + String(errMsg || "?").slice(0, 60) + " via " + dl.via);
  } catch (e2) { log("bugreport err " + String((e2 && e2.message) || e2).slice(0, 80)); }
}
export async function manualBugReport(host, engineName, game, getRomId, tail, log) {
  var r = await buildBugReport(host, engineName, game, getRomId, tail, "manual");
  var dl = await saveBugReport(r, "mlbug-f" + r.frame + "-manual.json");
  log("bugreport f=" + r.frame + " via " + dl.via + " -> Downloads/mlbug-f" + r.frame + "-manual.json");
  return r;
}
