// src/ui/shell.js -- thin shell helpers. No game logic, only DOM wiring:
// log view (timestamped, last 200 lines), status-line formatting, pad
// toasts. All controls are plain buttons/selects/inputs owned by index.html.
var NL = String.fromCharCode(10);
export function makeLog(logEl) {
  var lines = [];
  return function shellLog(msg) {
    var t = "";
    try { t = new Date().toISOString().slice(11, 19); } catch (e) { t = "?"; }
    lines.push("[" + t + "] " + msg);
    if (lines.length > 200) lines.splice(0, lines.length - 200);
    if (logEl) logEl.textContent = lines.join(NL);
    try { console.log("[ML] " + msg); } catch (e2) {}
  };
}
export function fmtStatus(s) {
  return "fps " + (s.fps == null ? "-" : Number(s.fps).toFixed(0)) +
    " | frame " + s.engineFrame +
    " | audio " + (s.audioReady ? (s.sampleRate + "Hz") : "locked") +
    " | " + s.scale + "/" + s.filter +
    " | vol " + Math.round(s.volume * 100) + "%" + (s.muted ? " (muted)" : "") +
    " | slot " + s.slot + " | pack " + (s.pack || "?") +
    " | game " + (s.game || "MLH1") +
    (s.running ? (s.paused ? " | PAUSED" : " | RUNNING") : " | stopped");
}
export function toast(toastEl, msg, ms) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(function () { toastEl.hidden = true; }, ms || 2000);
}
export function wirePadToasts(toastEl, log) {
  window.addEventListener("gamepadconnected", function (e) {
    var id = "pad";
    try { id = (e.gamepad && e.gamepad.id || "pad").slice(0, 40); } catch (err) {}
    toast(toastEl, "pad connected: " + id, 2500);
    if (log) log("pad connected: " + id);
  });
  window.addEventListener("gamepaddisconnected", function () {
    toast(toastEl, "pad disconnected", 2500);
    if (log) log("pad disconnected");
  });
}
// fetchFirst(urls, what): layout-proof loader. Tries each candidate URL in
// order and returns {url, bytes} for the first that answers HTTP 200.
// Needed because release targets lay the tree out differently (device/Pages/
// APK serve build/ at the root; the Perchance mirror serves src/ml/build/).
export async function fetchFirst(urls, what) {
  var last = null;
  for (var i = 0; i < urls.length; i++) {
    try {
      var r = await fetch(urls[i]);
      if (!r.ok) { last = new Error("HTTP " + r.status); continue; }
      return { url: urls[i], bytes: new Uint8Array(await r.arrayBuffer()) };
    } catch (e) { last = e; }
  }
  throw new Error(what + " not found (tried " + urls.join(", ") + "): " + String((last && last.message) || last));
}

