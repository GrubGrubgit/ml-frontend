// src/app.js -- ML production shell wiring (P5). One concern per module:
// this file owns DOM wiring + frame loop only. Game code lives in wasm;
// pads/pack/audio/video/tweaks live in their own modules. No engine logic.
import { DualPadBus, ML_LIVE_MASK } from "./input/bus.js";
import { attachKeyboardPort, cleanKeymap, KEYMAP_P1_DEFAULT, KEYMAP_P2_DEFAULT, ML_BUTTONS } from "./input/keyboard.js";
import { attachGamepads, pollGamepad, cleanPadmap, DEFAULT_PADMAP } from "./input/gamepad.js";
import { mountTouch } from "./input/touch.js";
import { AgentPads } from "./input/agent.js";
import { loadPrefs, savePrefs } from "./ui/prefs.js";
import { MLGameHost } from "./host.js";
import { GxHost } from "./gx/gx.js";
import { buildMLPK, verifyMLPK } from "./pack/mlpk.js";
import { savePack, loadPack, saveSlot, loadSlot, wipeAll, saveRom, loadRom } from "./pack/store.js";
import { makeMovie, parseMovie, replayMovie } from "./input/movie.js";
import { applyTweaks, buildTweaksPanel } from "./ui/tweaks.js";
import { openDebug, debugCheckBreak } from "./ui/debug.js";
import { HOCKEY_MAP, HOCKEY_STATE } from "./cheats/hockey.js";
import { makeLog, fmtStatus, toast, wirePadToasts, fetchFirst } from "./ui/shell.js";
import { autoTrapReport, autoFaultReport, manualBugReport, formatTrapBanner } from "./ui/report.js";
import { createRenderer } from "./video/renderer.js";
import { wireInstall } from "./ui/pwa.js";
import { openEditor } from "./ui/editor.js";
import { openEnhancements } from "./ui/enhance.js";
var APP_VERSION = "0.2.7";
function $(id) { return document.getElementById(id); }
var statusEl = $("statusEl"), shellEl = $("shellStatus"), logEl = $("logEl");
var canvas = $("gameCanvas");
var log = makeLog(logEl);
var logTail = [];
var logBase = log;
log = function (m) { logTail.push(String(m)); if (logTail.length > 200) logTail.shift(); return logBase(m); };
function romIdText() { return romBytes ? ((romName || "rom") + " " + romBytes.length + "B") : "unknown"; }
function mlGame() { return game(); }
function clearTrapBanner() { window.__mlTrapBanner = ""; window.__mlTrapBannerKey = ""; }
function showTrapBanner(b) {
  window.__mlTrapBanner = b;
  try { shellEl.textContent = b + " - paused; Report saves mlbug, Reset restarts"; } catch (e2) {}
  try { document.title = "ML-" + String(b).slice(0, 60); } catch (e3) {}
  try { toast($( "padToast"), b + " - paused", 8000); } catch (e4) {}
}
function shellOnStepErr(e) {
  var ti = null;
  try { ti = (host.trapInfo && host.trapInfo()) || null; } catch (e4) {}
  var errMsg = String((e && e.message) || e);
  if (ti) {
    var key = host.frame() + ":" + (ti.name || "-") + ":" + ti.val;
    if (window.__mlTrapBannerKey !== key) {
      window.__mlTrapBannerKey = key;
      var b = formatTrapBanner(ti, host.frame(), core());
      log(b);
      showTrapBanner(b);
      log("auto-paused on trap - state frozen for inspection");
    }
    if (replayState) replayPaused = true;
    try { paused = true; $("pauseBtn").textContent = "Resume"; } catch (e5) {}
  } else {
    log("step err " + errMsg);
    var fb = "FAULT f=" + host.frame() + " err=" + errMsg.slice(0, 60);
    if (window.__mlTrapBanner !== fb) showTrapBanner(fb);
    try { shellAutoFaultReport(errMsg); } catch (e7) {}
    if (replayState) replayPaused = true;
    try { paused = true; $("pauseBtn").textContent = "Resume"; } catch (e6) {}
  }
}
async function shellAutoTrapReport() {
  try { await autoTrapReport(host, core(), mlGame(), romIdText, logTail, log); } catch (e) {}
}
async function shellAutoFaultReport(errMsg) {
  try { await autoFaultReport(host, core(), mlGame(), romIdText, logTail, log, errMsg); } catch (e) {}
}
var errs = [];
window.addEventListener("error", function (e) { errs.push(String((e && e.message) || e)); });
var q = new URLSearchParams(location.search);
var AUTO = q.get("auto") === "1";
var prefs = loadPrefs();
var dual = new DualPadBus();
var host = new MLGameHost();
var agent = new AgentPads(dual, host);
var renderer = createRenderer(canvas);
var touchCtl = null, kbDetach1 = null, kbDetach2 = null, padDetach = null;
var audioCtx = null, gainNode = null, audioCursor = 0;
var running = false, paused = false, rafOn = false;
var replayState = null, replayPaused = false;
var gxHost = null, gxFrames = 0;
function core() { return ($("coreSel") && $("coreSel").value) || "recomp"; }
function gxActive() { return !!gxHost; }
var romBytes = null, livePack = null, liveMovie = null;
var romName = "";
var frames = 0, t0 = 0, fpsShown = 0;
function game() { return ($("gameSel") && $("gameSel").value) || "MLH1"; }
function packInfoText(info) {
  return "game=" + info.game + " size=" + info.payloadSize + " sha1=" + info.payloadSha1.slice(0, 12);
}
function refreshRomStatus() {
  var el = $("romStatus");
  if (romBytes) el.textContent = "ROM status: " + romBytes.length + " bytes";
  else el.textContent = "ROM status: ? (pick a ROM)";
}
function applyScale() {
  var vw = window.innerWidth || 800, vh = window.innerHeight || 600;
  var availW = Math.max(320, vw - 40), availH = Math.max(224, vh - 40);
  var cssW = 640, cssH = 448;
  if (prefs.scale === "fill") { cssW = availW; cssH = availH; }
  else if (prefs.scale === "fit" || prefs.scale === "stretch") {
    var s = Math.min(availW / 320, availH / 224);
    cssW = Math.max(320, Math.floor(320 * s)); cssH = Math.max(224, Math.floor(224 * s));
  } else {
    var k = Math.max(1, Math.floor(Math.min(availW / 320, availH / 224)));
    cssW = 320 * k; cssH = 224 * k;
  }
  var dpr = 1;
  try { dpr = window.devicePixelRatio || 1; } catch (e) {}
  renderer.setMode(prefs.scale, prefs.filter);
  renderer.resize(cssW, cssH, dpr);
}
function wireInputs() {
  if (kbDetach1) { try { kbDetach1(); } catch (e) {} kbDetach1 = null; }
  if (kbDetach2) { try { kbDetach2(); } catch (e) {} kbDetach2 = null; }
  if (padDetach) { try { padDetach(); } catch (e) {} padDetach = null; }
  if (touchCtl) { try { touchCtl.unmount(); } catch (e) {} touchCtl = null; }
  kbDetach1 = attachKeyboardPort(dual.p1, function () { return prefs.keymap1; });
  kbDetach2 = attachKeyboardPort(dual.p2, function () { return prefs.keymap2; });
  padDetach = attachGamepads(dual, { map: prefs.padmap, swapAB: prefs.swapAB, swapXY: prefs.swapXY,
    getAssign: function () { return prefs.assign; }, onDevices: renderPads });
  if (prefs.touch && !AUTO) {
    try { touchCtl = mountTouch(dual.p1, $("touchCtn"), { size: prefs.touchSize, opacity: prefs.touchOpacity }); }
    catch (e) { log("touch mount failed: " + e.message); }
  }
}
function renderPads(devs) {
  var el = $("padRemapCtn");
  var sig = (devs && devs.length) ? devs.map(function (d) { return d.index + ":" + d.id + ":" + d.connected; }).join("|") : "none";
  try { sig += "#" + JSON.stringify((typeof prefs !== "undefined" && prefs.assign) || {}); } catch (e) {}
  if (el._padSig === sig) return;
  el._padSig = sig;
  el.innerHTML = "";
  var h = document.createElement("div");
  h.innerHTML = "<b>Gamepads</b>";
  el.appendChild(h);
  if (!devs || !devs.length) {
    var n = document.createElement("div");
    n.textContent = "none";
    el.appendChild(n);
    return;
  }
  for (var i = 0; i < devs.length; i++) {
    (function (d) {
      var row = document.createElement("div");
      row.textContent = d.id.slice(0, 28) + " ";
      var sel = document.createElement("select");
      var cur = (d.id in prefs.assign) ? prefs.assign[d.id] : (d.index === 0 ? 0 : (d.index === 1 ? 1 : -1));
      var opts = [["-1", "off"], ["0", "P1"], ["1", "P2"]];
      for (var j = 0; j < opts.length; j++) {
        var op = document.createElement("option");
        op.value = opts[j][0]; op.textContent = opts[j][1];
        if (String(cur) === opts[j][0]) op.selected = true;
        sel.appendChild(op);
      }
      sel.addEventListener("change", function () { prefs.assign[d.id] = parseInt(sel.value, 10); prefs = savePrefs(prefs); });
      row.appendChild(sel);
      el.appendChild(row);
    })(devs[i]);
  }
}
function renderRemap() {
  var el = $("keyRemapCtn");
  el.innerHTML = "";
  var h = document.createElement("div");
  h.innerHTML = "<b>Remap (click, then press key)</b>";
  el.appendChild(h);
  var ports = [["keymap1", "P1", 0], ["keymap2", "P2", 1]];
  for (var p = 0; p < ports.length; p++) {
    (function (pt) {
      var h2 = document.createElement("div");
      h2.textContent = pt[1];
      el.appendChild(h2);
      for (var b = 0; b < ML_BUTTONS.length; b++) {
        (function (bb) {
          var codes = Object.keys(prefs[pt[0]]).filter(function (k) { return prefs[pt[0]][k] === bb.mask; });
          var btn = document.createElement("button");
          btn.textContent = bb.label + ":" + (codes.join("+") || "?");
          btn.addEventListener("click", function () {
            btn.textContent = bb.label + ":...";
            var once = function (e) {
              e.preventDefault();
              window.removeEventListener("keydown", once, true);
              var m = Object.assign({}, prefs[pt[0]]);
              var ks = Object.keys(m);
              for (var i = 0; i < ks.length; i++) if (m[ks[i]] === bb.mask) delete m[ks[i]];
              m[e.code] = bb.mask;
              prefs[pt[0]] = cleanKeymap(m, pt[2] === 1 ? KEYMAP_P2_DEFAULT : KEYMAP_P1_DEFAULT);
              prefs = savePrefs(prefs);
              renderRemap();
            };
            window.addEventListener("keydown", once, true);
          });
          el.appendChild(btn);
        })(ML_BUTTONS[b]);
      }
    })(ports[p]);
  }
}
function syncPanel() {
  $("scaleSel").value = prefs.scale;
  $("filterSel").value = prefs.filter;
  $("volumeInput").value = Math.round(prefs.volume * 100);
  $("muteBtn").textContent = prefs.muted ? "Unmute" : "Mute";
  $("touchInput").checked = prefs.touch;
  $("touchSizeInput").value = prefs.touchSize;
  $("touchOpacityInput").value = prefs.touchOpacity;
  $("swapABInput").checked = prefs.swapAB;
  $("swapXYInput").checked = prefs.swapXY;
  $("slotSel").value = String(prefs.slot || 1);
  applyScale();
  renderRemap();
}
function updateStatus() {
  var s = {
    fps: fpsShown, engineFrame: gxActive() ? gxFrames : host.frame(), audioReady: !!audioCtx,
    sampleRate: audioCtx ? audioCtx.sampleRate : 0,
    scale: prefs.scale, filter: prefs.filter, volume: prefs.volume,
    muted: prefs.muted, slot: $("slotSel").value, pack: livePack ? livePack.info.game : "?",
    game: game(), running: running, paused: paused
  };
  if (window.__mlTrapBanner) shellEl.textContent = window.__mlTrapBanner + " - paused; Report saves mlbug, Reset restarts | " + fmtStatus(s);
  else shellEl.textContent = fmtStatus(s);
}
function ensureAudio() {
  if (audioCtx) { try { if (audioCtx.state === "suspended") audioCtx.resume(); } catch (eR) {} return true; }
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
    gainNode = audioCtx.createGain();
    gainNode.gain.value = prefs.muted ? 0 : prefs.volume;
    gainNode.connect(audioCtx.destination);
    audioCursor = audioCtx.currentTime + 0.05;
    try { audioCtx.resume(); } catch (eR2) {}
    return true;
  } catch (e) { return false; }
}
function presentFrame() {
  var fb = host.videoBytes();
  renderer.upload(fb);
  var rc = renderer.present();
  if (rc !== 0) log("video present err " + rc);
  if (ensureAudio()) {
    try {
      var smp = host.audioFrame();
      var rate = audioCtx.sampleRate || 44100;
      var outLen = Math.max(1, Math.round(smp.length * rate / 44100));
      var buf = audioCtx.createBuffer(1, outLen, rate);
      var ch = buf.getChannelData(0);
      for (var ai = 0; ai < outLen; ai++) {
        var pos = ai * smp.length / outLen;
        var i0 = Math.floor(pos), fr = pos - i0;
        var va = smp[i0] / 32768, vb = (i0 + 1 < smp.length) ? smp[i0 + 1] / 32768 : va;
        var vv = (va + (vb - va) * fr) * 0.9;
        ch[ai] = vv > 1 ? 1 : (vv < -1 ? -1 : vv);
      }
      var src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(gainNode);
      if (audioCursor < audioCtx.currentTime) audioCursor = audioCtx.currentTime + 0.02;
      src.start(audioCursor);
      audioCursor += outLen / rate;
    } catch (e) {}
  }
}
var accT = 0, lastT = 0;
async function frameOnce() {
        if (gxActive()) {
          var gm = dual.masks();
          gxHost.setPads(gm[0] & 4095, gm[1] & 4095);
          gxHost.frame();
          gxFrames++;
          if (gxFrames % 30 === 0) { var gnw = performance.now(); if (t0) fpsShown = Math.round(gxFrames * 1000 / (gnw - t0)); updateStatus(); }
          statusEl.textContent = "gx frame=" + gxFrames;
          return;
        }
        if (replayState) {
          var pr = replayState.pairs[replayState.i];
          await host.go(1, pr[0] & ML_LIVE_MASK, pr[1] & ML_LIVE_MASK);
          replayState.i++;
          if (replayState.i >= replayState.pairs.length) {
            replayState = null;
            $("movieInfo").textContent = "replay finished, live control";
            log("replay finished frame=" + host.frame());
          }
        } else {
          var ms = dual.masks();
          await host.go(1, ms[0] & ML_LIVE_MASK, ms[1] & ML_LIVE_MASK);
        }
        presentFrame();
        frames++;
        if (frames % 30 === 0) {
          var now = performance.now();
          if (t0) fpsShown = Math.round(frames * 1000 / (now - t0));
          updateStatus();
        }
        statusEl.textContent = "frame=" + host.frame() + " hash=" + host.hash();
        var dbreak = debugCheckBreak(host);
        if (dbreak) { paused = true; $("pauseBtn").textContent = "Resume"; log("debug break: " + dbreak + " at frame " + host.frame()); updateStatus(); }
}
function loop() {
  requestAnimationFrame(loop);
  if (!running) return;
  if (paused || replayPaused) { accT = 0; lastT = 0; return; }
  var nowMs = performance.now();
  if (!lastT) lastT = nowMs;
  var dt = (nowMs - lastT) / 1000; lastT = nowMs;
  if (dt > 0.25) dt = 0.25;
  accT += dt;
  var steps = Math.floor(accT * 60);
  if (steps <= 0) return;
  if (steps > 3) { steps = 3; accT = 0; } else accT -= steps / 60;
  (async function () {
    try {
      for (var stN = 0; stN < steps; stN++) await frameOnce();
    } catch (e) {
      try { shellOnStepErr(e); } catch (e2) {}
      try { await shellAutoTrapReport(); } catch (e3) {}
      try { await shellAutoFaultReport(String((e && e.message) || e)); } catch (e4) {}
      running = true; paused = true;
      try { $("pauseBtn").textContent = "Resume"; } catch (e5) {}
      updateStatus();
    }
  })();
}
function kickLoop() {
  if (rafOn) return;
  try { clearTrapBanner(); } catch (eCB) {}
  rafOn = true;
  frames = 0; accT = 0; lastT = 0;
  t0 = performance.now();
  requestAnimationFrame(loop);
}
function romAscii(b, off, len) {
  var s = "";
  for (var i = 0; i < len; i++) { var c = b[off + i]; s += (c >= 32 && c < 127) ? String.fromCharCode(c) : "?"; }
  return s;
}
function romMagic(b) { return romAscii(b, 256, 4); }
function normalizeRom(bytes, game) {
  if (!bytes || bytes.length < 1048576)
    return { error: "bad ROM file (" + (bytes ? bytes.length : 0) + " bytes) - need the full .md/.bin/.gen (hockey is 2097152 bytes)" };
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
    for (var blk = 0; blk + 16384 <= b.length; blk += 16384)
      for (var k = 0; k < 8192; k++) { nb[blk + 2 * k] = b[blk + k]; nb[blk + 2 * k + 1] = b[blk + 8192 + k]; }
    b = nb;
  }
  if (romMagic(b) !== "SEGA")
    return { error: "not a Genesis ROM (no SEGA header at 0x100) - re-dump or re-download the .md file" };
  var name = romAscii(b, 288, 48);
  if (game === "MLH1" && name.indexOf("FOOTBALL") >= 0)
    return { error: "that is MUTANT LEAGUE FOOTBALL but Hockey is selected - pick the HOCKEY rom (or switch game)" };
  if (game !== "MLH1")
    return { error: "football core pending (second core follows hockey ship)" };
  if (name.indexOf("HOCKEY") < 0 && name.indexOf("MUTANT") < 0)
    return { error: "ROM says " + name.trim() + " - not Mutant League Hockey" };
  return { rom: b, name: name.trim() };
}
// Engine wasm URL candidates: release targets lay the tree out differently
// (device/Pages/APK serve build/ at root; the Perchance mirror serves
// src/ml/build/), so probe in order instead of hardcoding one layout.
var WASM_URLS = ["build/ml_spike.wasm", "src/ml/build/ml_spike.wasm"];
async function restoreCachedRom() {
  if (romBytes) return true;
  try {
    var cr = await loadRom(game());
    if (!cr || cr.length < 1048576) return false;
    var vr = normalizeRom(cr, game());
    if (vr.error) { log("cached rom rejected: " + vr.error); return false; }
    romBytes = vr.rom; romName = vr.name;
    log("ROM restored from cache: " + vr.name + " (" + vr.rom.length + " bytes)");
    statusEl.textContent = "ROM ready: " + vr.name + " - press Start";
    refreshRomStatus();
    return true;
  } catch (e) { log("rom restore failed: " + String((e && e.message) || e)); return false; }
}
async function bootGame(bytes) {
  var nr = normalizeRom(bytes, game());
  if (nr.error) {
    statusEl.textContent = "ROM rejected: " + nr.error;
    log("boot refused: " + nr.error);
    return false;
  }
  bytes = nr.rom;
  romName = nr.name;
  log("ROM ok: " + nr.name + " (" + bytes.length + " bytes)");
  replayState = null; replayPaused = false;
  romBytes = bytes;
  saveRom(game(), bytes).then(function () { log("rom cached (" + bytes.length + " bytes)"); }).catch(function (eC) { log("rom cache failed: " + String((eC && eC.message) || eC)); });
  refreshRomStatus();
  if (gxHost) { try { gxHost.stop(); } catch (eGS) {} gxHost = null; }
  if (core() === "gx") {
    gxHost = new GxHost(canvas);
    var ginfo = await gxHost.boot(bytes);
    gxFrames = 0;
    running = true; paused = false;
    kickLoop();
    statusEl.textContent = "gx running " + ginfo.w + "x" + ginfo.h + " hw=" + ginfo.hw;
    log("gx boot ok " + ginfo.w + "x" + ginfo.h);
    updateStatus();
    return true;
  }
  var wasm = (await fetchFirst(WASM_URLS, "engine wasm")).bytes;
  await host.spawn(wasm, romBytes);
  running = true;
  paused = false;
  kickLoop();
  statusEl.textContent = "running frame=" + host.frame() + " hash=" + host.hash();
  log("boot ok frame=" + host.frame() + " hash=" + host.hash());
  updateStatus();
  return true;
}
async function bootPackBytes(bytes) {
  var info = await verifyMLPK(bytes);
  livePack = { bytes: bytes, info: info };
  $("packInfo").textContent = packInfoText(info);
  $("metaEl").textContent = packInfoText(info);
  log("pack verified " + packInfoText(info));
  return bootGame(info.payload);
}
function wireShell() {
  $("startBtn").addEventListener("click", async function () {
    ensureAudio();
    try { if (audioCtx && audioCtx.resume) await audioCtx.resume(); } catch (eAR) {}
    try { if (gainNode) gainNode.gain.value = prefs.muted ? 0 : prefs.volume; } catch (eG) {}
    if (gxHost && gxHost.actx) { try { gxHost.actx.resume(); } catch (eGR) {} }
    if (paused) { paused = false; updateStatus(); return; }
    if (gxActive() && gxFrames > 0) { running = true; kickLoop(); updateStatus(); return; }
    if (host.inst && host.frame() > 0) { running = true; kickLoop(); updateStatus(); return; }
    if (romBytes) { try { await bootGame(romBytes); } catch (eB) { try { shellOnStepErr(eB); } catch (eC) {} try { await shellAutoTrapReport(); } catch (eD) {} } return; }
    var lp = await loadPack(game()).catch(function () { return null; });
    if (lp && lp.pack) { await bootPackBytes(new Uint8Array(lp.pack)); return; }
    try { $("romInput").click(); } catch (e) {}
    toast($("padToast"), "no ROM yet: pick a file above, or paste a ROM URL", 2500);
  });
  $("resetBtn").addEventListener("click", async function () {
    if (gxActive()) { if (romBytes) await bootGame(romBytes); return; }
    if (!host.inst) return;
    try { await host.reset(); } catch (eR0) { try { shellOnStepErr(eR0); } catch (eR1) {} try { await shellAutoTrapReport(); } catch (eR2) {} updateStatus(); return; }
    running = true; paused = false;
    kickLoop();
    log("reset frame=" + host.frame());
    updateStatus();
  });
  $("pauseBtn").addEventListener("click", function () {
    if (!running) return;
    paused = !paused;
    $("pauseBtn").textContent = paused ? "Resume" : "Pause";
    updateStatus();
  });
  $("stopBtn").addEventListener("click", function () {
    if (gxHost) { try { gxHost.stop(); } catch (eGX) {} }
    running = false; paused = false;
    $("pauseBtn").textContent = "Pause";
    updateStatus();
  });
  $("coreSel").addEventListener("change", function () {
    running = false; paused = false;
    if (gxHost) { try { gxHost.stop(); } catch (eCC) {} gxHost = null; }
    replayState = null; replayPaused = false;
    $("pauseBtn").textContent = "Pause";
    log("core switched to " + core() + " (stopped, press Start)");
    updateStatus();
  });
  $("saveBtn").addEventListener("click", async function () {
    if (gxActive()) { toast($("padToast"), "slots need recomp core", 2000); return; }
    var n = parseInt($("slotSel").value, 10);
    prefs.slot = n; prefs = savePrefs(prefs);
    await saveSlot(n, game(), host.save());
    log("saved slot " + n + " frame " + host.frame());
    updateStatus();
  });
  $("loadBtn").addEventListener("click", async function () {
    if (gxActive()) { toast($("padToast"), "slots need recomp core", 2000); return; }
    var n = parseInt($("slotSel").value, 10);
    var d = await loadSlot(n, game());
    if (!d) { toast($("padToast"), "empty slot " + n, 2000); return; }
    await host.load(d);
    running = true; paused = false;
    kickLoop();
    log("loaded slot " + n + " frame " + host.frame());
    updateStatus();
  });
  $("shotBtn").addEventListener("click", function () {
    try {
      var a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = "ml-shot-f" + (gxActive() ? gxFrames : host.frame()) + ".png";
      a.click();
      log("shot frame " + (gxActive() ? gxFrames : host.frame()));
    } catch (e) { log("shot failed: " + e.message); }
  });
  $("reportBtn").addEventListener("click", function () {
    var parts = [];
    parts.push("ML report " + new Date().toISOString());
    parts.push(shellEl.textContent);
    parts.push("status: " + statusEl.textContent);
    parts.push("prefs: " + JSON.stringify(prefs));
    parts.push("renderer: " + renderer.kind + " digest=" + renderer.lastDigest);
    parts.push("log tail:");
    parts.push(logEl.textContent.split(String.fromCharCode(10)).slice(-30).join(String.fromCharCode(10)));
    var blob = new Blob([parts.join(String.fromCharCode(10))], { type: "text/plain" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ml-report.txt";
    a.click();
    try { manualBugReport(host, core(), mlGame(), romIdText, logTail, log).catch(function (eR) { log("report err " + eR.message); }); } catch (eR2) { log("report err"); }
  });
  $("fsBtn").addEventListener("click", function () {
    renderer.enterFullscreen($("playCtn")).catch(function (e) { toast($("padToast"), "fullscreen: " + e.message, 2000); });
  });
  $("movieBtn").addEventListener("click", function () {
    if (gxActive()) { toast($("padToast"), "movies need recomp core", 2000); return; }
    var sv = host.save();
    liveMovie = makeMovie(sv.pads, game(), sv.hash);
    $("movieInfo").textContent = "movie: " + liveMovie.pairs.length + " frames, hash " + sv.hash;
    var blob = new Blob([JSON.stringify(liveMovie)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ml-movie.json";
    a.click();
    log("movie exported " + liveMovie.pairs.length + "f");
  });
  $("movieLoadBtn").addEventListener("click", function () { $("movieInput").click(); });
  $("movieInput").addEventListener("change", async function () {
    var f = $("movieInput").files[0];
    if (!f) return;
    try {
      liveMovie = parseMovie(JSON.parse(await f.text()));
      $("movieInfo").textContent = "movie loaded: " + liveMovie.pairs.length + " frames";
      log("movie loaded " + liveMovie.pairs.length + "f");
    } catch (e) { $("movieInfo").textContent = "movie import failed"; }
  });
  $("rPlayBtn").addEventListener("click", async function () {
    if (!liveMovie) { toast($("padToast"), "no movie loaded", 2000); return; }
    if (!romBytes) { toast($("padToast"), "pick a ROM first", 2000); return; }
    if (gxActive()) { toast($("padToast"), "replay needs recomp core", 2000); return; }
    var wasm = (await fetchFirst(WASM_URLS, "engine wasm")).bytes;
    await host.spawn(wasm, romBytes);
    replayState = { pairs: liveMovie.pairs, i: 0 };
    replayPaused = false;
    $("rPauseBtn").textContent = "R Pause";
    $("movieInfo").textContent = "replaying " + liveMovie.pairs.length + "f";
    running = true; paused = false;
    kickLoop();
    log("replaying " + liveMovie.pairs.length + "f");
    updateStatus();
  });
  $("rStopBtn").addEventListener("click", async function () {
    replayState = null; replayPaused = false;
    if (romBytes) await bootGame(romBytes);
  });
  $("recBtn").addEventListener("click", async function () {
    liveMovie = null;
    replayState = null; replayPaused = false;
    $("movieInfo").textContent = "recording (live play)";
    if (romBytes) await bootGame(romBytes);
  });
  $("rPauseBtn").addEventListener("click", function () {
    if (!replayState) { toast($("padToast"), "no replay running", 2000); return; }
    replayPaused = !replayPaused;
    $("rPauseBtn").textContent = replayPaused ? "R Resume" : "R Pause";
    $("movieInfo").textContent = replayPaused ? ("paused at " + replayState.i + "/" + replayState.pairs.length) : "replaying";
    updateStatus();
  });
  $("rRestartBtn").addEventListener("click", async function () {
    if (!liveMovie) { toast($("padToast"), "no movie loaded", 2000); return; }
    if (!romBytes) { toast($("padToast"), "pick a ROM first", 2000); return; }
    var wasm = (await fetchFirst(WASM_URLS, "engine wasm")).bytes;
    await host.spawn(wasm, romBytes);
    replayState = { pairs: liveMovie.pairs, i: 0 };
    replayPaused = false;
    if (gxActive()) { toast($("padToast"), "replay needs recomp core", 2000); return; }
    $("rPauseBtn").textContent = "R Pause";
    running = true; paused = false;
    kickLoop();
    updateStatus();
  });
  $("scaleSel").addEventListener("change", function () { prefs.scale = $("scaleSel").value; prefs = savePrefs(prefs); applyScale(); updateStatus(); });
  $("filterSel").addEventListener("change", function () { prefs.filter = $("filterSel").value; prefs = savePrefs(prefs); applyScale(); updateStatus(); });
  $("volumeInput").addEventListener("input", function () {
    prefs.volume = Number($("volumeInput").value) / 100;
    prefs = savePrefs(prefs);
    if (gainNode) gainNode.gain.value = prefs.muted ? 0 : prefs.volume;
    updateStatus();
  });
  $("muteBtn").addEventListener("click", function () {
    prefs.muted = !prefs.muted;
    prefs = savePrefs(prefs);
    $("muteBtn").textContent = prefs.muted ? "Unmute" : "Mute";
    if (gainNode) gainNode.gain.value = prefs.muted ? 0 : prefs.volume;
    updateStatus();
  });
  $("touchInput").addEventListener("change", function () { prefs.touch = $("touchInput").checked; prefs = savePrefs(prefs); wireInputs(); });
  $("touchSizeInput").addEventListener("input", function () { prefs.touchSize = Number($("touchSizeInput").value); prefs = savePrefs(prefs); wireInputs(); });
  $("touchOpacityInput").addEventListener("input", function () { prefs.touchOpacity = Number($("touchOpacityInput").value); prefs = savePrefs(prefs); wireInputs(); });
  $("swapABInput").addEventListener("change", function () { prefs.swapAB = $("swapABInput").checked; prefs = savePrefs(prefs); wireInputs(); });
  $("swapXYInput").addEventListener("change", function () { prefs.swapXY = $("swapXYInput").checked; prefs = savePrefs(prefs); wireInputs(); });
  $("slotSel").addEventListener("change", function () { prefs.slot = parseInt($("slotSel").value, 10); prefs = savePrefs(prefs); updateStatus(); });
  $("gameSel").addEventListener("change", async function () { romBytes = null; romName = ""; await restoreCachedRom(); refreshRomStatus(); updateStatus(); });
  $("pickBtn").addEventListener("click", function () { $("romInput").click(); });
  $("romInput").addEventListener("change", async function () {
    var f = $("romInput").files[0];
    if (!f) return;
    try {
      var buf = new Uint8Array(await f.arrayBuffer());
      var nm = (f.name || "").toLowerCase();
      if (nm && !/(\.md|\.bin|\.gen|\.smd)$/.test(nm)) log("picked " + f.name + " (odd extension, trying anyway)");
      await bootGame(buf);
    } catch (e) {
      statusEl.textContent = "boot failed: " + String((e && e.message) || e);
      log("boot failed: " + String((e && e.message) || e));
    }
  });
  $("romUrlBtn").addEventListener("click", async function () {
    var u = ($("romUrlInput").value || "").trim();
    if (!u) { toast($("padToast"), "paste a ROM URL first", 2000); return; }
    if (!/^https?:\/\//i.test(u)) { toast($("padToast"), "URL must start with http(s)://", 2000); return; }
    statusEl.textContent = "fetching ROM...";
    log("fetching ROM " + u.slice(0, 80));
    try {
      var r = await fetch(u);
      if (!r.ok) throw new Error("HTTP " + r.status);
      var ab = await r.arrayBuffer();
      await bootGame(new Uint8Array(ab));
    } catch (e) {
      statusEl.textContent = "URL load failed: " + String((e && e.message) || e);
      log("url load failed: " + String((e && e.message) || e));
    }
  });
  $("dropEl").addEventListener("dragover", function (e) { e.preventDefault(); });
  $("dropEl").addEventListener("drop", async function (e) {
    e.preventDefault();
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    await bootGame(new Uint8Array(await f.arrayBuffer()));
  });
  $("wipeBtn").addEventListener("click", async function () {
    await wipeAll();
    try { localStorage.removeItem("ml-prefs-v1"); } catch (e) {}
    prefs = loadPrefs();
    syncPanel(); wireInputs(); refreshRomStatus();
    $("metaEl").textContent = "cache wiped";
    log("cache wiped");
  });
  $("packBuildBtn").addEventListener("click", async function () {
    if (!romBytes) { toast($("padToast"), "pick a ROM first", 2000); return; }
    var pk = await buildMLPK(romBytes, game());
    var info = await verifyMLPK(pk);
    livePack = { bytes: pk, info: info };
    $("packInfo").textContent = packInfoText(info);
    $("metaEl").textContent = packInfoText(info);
    log("pack built " + packInfoText(info));
    updateStatus();
  });
  $("packSaveBtn").addEventListener("click", async function () {
    if (!livePack) { toast($("padToast"), "no pack built", 2000); return; }
    await savePack(livePack.info.game, livePack.bytes, livePack.info);
    $("packInfo").textContent = packInfoText(livePack.info) + " saved";
    log("pack saved " + livePack.info.game);
  });
  $("packLoadBtn").addEventListener("click", async function () {
    var r = await loadPack(game());
    if (!r) { $("packInfo").textContent = "no saved pack for " + game(); return; }
    livePack = { bytes: new Uint8Array(r.pack), info: r.info };
    $("packInfo").textContent = packInfoText(livePack.info) + " loaded";
    $("metaEl").textContent = packInfoText(livePack.info);
    log("pack loaded " + packInfoText(livePack.info));
    updateStatus();
  });
  $("packBootBtn").addEventListener("click", async function () {
    if (livePack) { await bootPackBytes(livePack.bytes); return; }
    var r = await loadPack(game());
    if (r && r.pack) { await bootPackBytes(new Uint8Array(r.pack)); return; }
    toast($("padToast"), "no pack (build or load one)", 2000);
  });
  $("editorBtn").addEventListener("click", function () { showEditor(); });
  $("enhBtn").addEventListener("click", function () { showEnh(); });
  window.addEventListener("resize", applyScale);
  window.addEventListener("hashchange", routeHash);
}
function showEditor() {
  $("editorCtn").hidden = false;
  openEditor(game(), $("edStub"));
  log("editor placeholder shown");
}
function showEnh() {
  $("enhCtn").hidden = false;
  openEnhancements($("enhStub"));
  log("enhancements placeholder shown");
}
function routeHash() {
  if (location.hash === "#/editor") showEditor();
}
window.ML = {
  host: host, dual: dual, agent: agent,
  prefs: function () { return prefs; },
  start: function () { $("startBtn").click(); },
  stop: function () { $("stopBtn").click(); },
  reset: function () { $("resetBtn").click(); },
  pause: function () { $("pauseBtn").click(); },
  step: function (p1, p2) { return host.step(p1 || 0, p2 || 0); },
  pad: function (p1, p2) { dual.p1.setSource("agent", p1 || 0); dual.p2.setSource("agent", p2 || 0); },
  screenshot: function () { return canvas.toDataURL("image/png"); },
  save: function () { return host.save(); },
  load: function (d) { return host.load(d); },
  stats: function () {
    if (gxActive()) return { frame: gxFrames, hash: "gx", renderer: "gx",
      digest: "n/a", running: running, paused: paused };
    return { frame: host.frame(), hash: host.hash(), renderer: renderer.kind,
      digest: renderer.lastDigest, running: running, paused: paused };
  }
};
host.cheatsApply = function (ex) { applyTweaks(ex, HOCKEY_STATE, HOCKEY_MAP); };
async function auto() {
  try {
    var tresp0 = await fetch("testrom.md");
    if (!tresp0.ok) { document.title = "ML-P5-FAIL testrom HTTP " + tresp0.status; return; }
    var rbuf0 = await tresp0.arrayBuffer();
    if (rbuf0.byteLength < 1048576) { document.title = "ML-P5-FAIL testrom small"; return; }
    var rom = new Uint8Array(rbuf0);
    var wasm = (await fetchFirst(WASM_URLS, "engine wasm")).bytes;
    var S = 128, R = 8, B = 32;
    var script = function (f) {
      var m = 0;
      if (f >= 10 && f < 30) m = S;
      else if (f >= 120 && f < 200) m = R;
      else if (f >= 200 && f < 230) m = R | B;
      return [m, 0];
    };
    var runOnce = async function () {
      await host.spawn(wasm, rom);
      for (var f = 0; f < 300; f++) { var s = script(f); await host.go(1, s[0], s[1]); }
      return host.hash();
    };
    await runOnce();
    var h1 = host.hash();
    var log1 = host.save();
    await runOnce();
    var h2 = host.hash();
    if (h1 !== h2) { document.title = "ML-P5-FAIL hash " + h1 + " vs " + h2; return; }
    var f0 = host.frame();
    await host.load(log1);
    if (host.frame() !== f0 || host.hash() !== h1) { document.title = "ML-P5-FAIL replay"; return; }
    prefs.volume = 0.33;
    prefs.scale = "stretch";
    prefs = savePrefs(prefs);
    var p1 = loadPrefs();
    if (p1.volume !== 0.33 || p1.scale !== "stretch") { document.title = "ML-P5-FAIL prefs"; return; }
    prefs.scale = "integer";
    prefs = savePrefs(prefs);
    try { var g = pollGamepad(null, {}); if (g.length !== 0) throw new Error("pad"); }
    catch (e) { document.title = "ML-P5-FAIL padpure"; return; }
    var fb = host.videoBytes();
    renderer.upload(fb);
    var rc = renderer.present();
    if (rc !== 0) { document.title = "ML-P5-FAIL present " + rc; return; }
    var nz = 0;
    for (var i = 0; i < fb.length; i += 4) if (fb[i] | fb[i + 1] | fb[i + 2]) nz++;
    if (nz < 1000) { document.title = "ML-P5-FAIL fb " + nz; return; }
    if (!renderer.lastDigest || renderer.lastDigest === "0") { document.title = "ML-P5-FAIL digest"; return; }
    var pk = await buildMLPK(rom, "MLH1");
    var pinfo = await verifyMLPK(pk);
    if (pinfo.game !== "MLH1" || pinfo.payload.length !== rom.length) { document.title = "ML-P5-FAIL pack"; return; }
    await savePack("MLH1", pk, pinfo);
    var lp = await loadPack("MLH1");
    if (!lp || lp.pack.length !== pk.length) { document.title = "ML-P5-FAIL idb-pack"; return; }
    var linfo = await verifyMLPK(new Uint8Array(lp.pack));
    if (linfo.payloadSha1 !== pinfo.payloadSha1) { document.title = "ML-P5-FAIL idb-hash"; return; }
    await host.spawn(wasm, linfo.payload);
    for (var f2 = 0; f2 < 300; f2++) { var sc = script(f2); await host.go(1, sc[0], sc[1]); }
    var h3 = host.hash();
    if (h3 !== h1) { document.title = "ML-P5-FAIL packboot"; return; }
    await saveSlot(1, "MLH1", host.save());
    var sd = await loadSlot(1, "MLH1");
    if (!sd) { document.title = "ML-P5-FAIL slotempty"; return; }
    await host.load(sd);
    if (host.hash() !== h3) { document.title = "ML-P5-FAIL slot"; return; }
    var mv = makeMovie(host.save().pads, "MLH1", host.hash());
    var pm = parseMovie(JSON.parse(JSON.stringify(mv)));
    await host.spawn(wasm, rom);
    await replayMovie(host, pm.pairs);
    if (host.hash() !== h1) { document.title = "ML-P5-FAIL movie"; return; }
    await host.spawn(wasm, rom);
    replayState = { pairs: pm.pairs, i: 0 };
    for (var f7 = 0; f7 < pm.pairs.length; f7++) { var s7 = pm.pairs[f7]; await host.go(1, s7[0], s7[1]); }
    replayState = null;
    if (host.hash() !== h1) { document.title = "ML-P5-FAIL movie-inc"; return; }
    await host.spawn(wasm, rom);
    for (var ff = 0; ff < 10; ff++) await host.go(1, 0, 0);
    var ex = host.inst.exports;
    var twAddr = 16773376;
    var was = ex.ml_ram_rd(twAddr);
    ex.ml_ram_wr(twAddr, (was + 1) & 255);
    if (ex.ml_ram_rd(twAddr) !== ((was + 1) & 255)) { document.title = "ML-P5-FAIL ramwr"; return; }
    ex.ml_ram_wr(twAddr, was);
    await host.spawn(wasm, rom);
    var UH = [];
    for (var f4 = 0; f4 < 300; f4++) { var s4 = script(f4); await host.go(1, s4[0], s4[1]); UH.push(host.hash()); }
    await host.spawn(wasm, rom);
    HOCKEY_STATE.freezeFadeVal = host.inst.exports.ml_ram_rd(0xFFDB24);
    HOCKEY_STATE.freezeFade = true;
    var PH = [];
    for (var f5 = 0; f5 < 300; f5++) { var s5 = script(f5); await host.go(1, s5[0], s5[1]); PH.push(host.hash()); }
    HOCKEY_STATE.freezeFade = false;
    var tfd = -1, tnd = 0;
    for (var f6 = 0; f6 < 300; f6++) if (PH[f6] !== UH[f6]) { if (tfd < 0) tfd = f6; tnd++; }
    if (tfd < 1 || tnd < 100) { document.title = "ML-P5-FAIL tweak " + tfd + "/" + tnd; return; }
    openEditor("MLH1", $("edStub"));
    if ($("edStub").textContent.indexOf("placeholder") < 0) { document.title = "ML-P5-FAIL editor"; return; }
    openEnhancements($("enhStub"));
    if ($("enhStub").textContent.indexOf("placeholder") < 0) { document.title = "ML-P5-FAIL enh"; return; }
    if (!window.ML || !window.ML.stats || window.ML.stats().frame !== host.frame()) { document.title = "ML-P5-FAIL agent"; return; }
    if (errs.length) { document.title = "ML-P5-FAIL console " + errs[0].slice(0, 60); return; }
    $("statusEl").textContent = "READY " + h1 + " renderer=" + renderer.kind;
    document.title = "ML-P5-READY " + h1 + " " + renderer.kind + " " + renderer.lastDigest;
  } catch (e) { document.title = "ML-P5-FAIL " + String((e && e.message) || e).slice(0, 80); }
}
(async function () {
  openDebug(host, $("debugPanel"));
  buildTweaksPanel($("tweakList"), null, HOCKEY_STATE, HOCKEY_MAP, function () { return host.inst ? host.inst.exports : null; });
  wireShell();
  wireInputs();
  syncPanel();
  wirePadToasts($("padToast"), log);
  wireInstall($("installBtn"), log);
  await restoreCachedRom();
  refreshRomStatus();
  routeHash();
  updateStatus();
  try { document.getElementById("verEl").textContent = "v" + APP_VERSION; } catch (eV) {}
  log("ml-frontend v" + APP_VERSION + " renderer: " + renderer.kind + " (guest 320x224)");
  if (AUTO) { await auto(); return; }
  if (!romBytes) statusEl.textContent = "pick a ROM file to begin";
  else statusEl.textContent = "ROM ready: " + (romName || "cached") + " - press Start";
  log("waiting for Start (explicit press only)");
})();
