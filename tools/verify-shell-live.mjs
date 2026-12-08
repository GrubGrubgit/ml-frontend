// verify-shell-live.mjs -- LIVE shell smoke: drives the real UI path that
// ?auto=1 bypasses (ROM picker upload, Start click, rAF loop, touch mount,
// Pause/Resume/Stop buttons, viewport overflow). No test hooks in product.
// usage: ML_ROM=/path/rom.md ML_PAGE=index.html node tools/verify-shell-live.mjs
// env: ML_SHOT, ML_MINFRAMES (default 150), ML_TIMEOUT (default 120000), WINSIZE.
import { spawn, execSync } from "child_process";
import { writeFileSync, statSync, rmSync } from "fs";
var ROM = process.env.ML_ROM || "";
var PAGE = process.env.ML_PAGE || "index.html";
var SHOT = process.env.ML_SHOT || "work/shot-live.png";
var MINF = parseInt(process.env.ML_MINFRAMES || "150", 10);
var TMO = parseInt(process.env.ML_TIMEOUT || "120000", 10);
var PORT = parseInt(process.env.WDPORT || "9517", 10);
var PROF = process.env.PROFILE || ("work/chrome-live-" + process.pid);
if (!ROM) { console.log("LIVE-FAIL no ML_ROM"); process.exit(1); }
var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
async function api(method, path, body) {
  var ctl = new AbortController();
  var to = setTimeout(function () { ctl.abort(); }, parseInt(process.env.WD_ABORT_MS || "60000", 10));
  try {
  var r = await fetch("http://127.0.0.1:" + PORT + path, {
    method: method, headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: ctl.signal
  });
  var j = await r.json();
  if (j.status || (j.value && j.value.error)) throw new Error("wd-status:" + (j.status || j.value.error) + " " + JSON.stringify(j.value).slice(0, 200));
  return j.value;
  } catch (e) {
  if (ctl.signal.aborted) throw new Error("wd-abort:" + path + ":" + ((e && e.message) || e));
  throw e;
  } finally { clearTimeout(to); }
}
function val(v) {
  if (v && typeof v === "object" && ("element-6066-11e4-a52e-4f735466cecf" in v)) return v["element-6066-11e4-a52e-4f735466cecf"];
  return v;
}
(async function () {
  var drv = spawn("chromedriver", ["--port=" + PORT, "--silent"], { stdio: "ignore" });
  await sleep(1500);
  try {
    var chromeArgs = ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--memory-pressure-off", "--disable-gpu", "--window-size=" + (process.env.WINSIZE || "800,600")];
    chromeArgs.push("--user-data-dir=" + PROF);
    chromeArgs = chromeArgs.concat((process.env.CHROME_EXTRA || "").split(" ").filter(function (x) { return x.length > 0; }));
    var s = await api("POST", "/session", { capabilities: { alwaysMatch: { browserName: "chrome", "goog:chromeOptions": { args: chromeArgs }, "goog:loggingPrefs": { browser: "ALL" } } } });
    var sid = s.sessionId;
    try {
      await api("POST", "/session/" + sid + "/url", { url: "http://127.0.0.1:8901/" + PAGE });
      await sleep(2000);
      console.log("LIVE at-page " + await api("GET", "/session/" + sid + "/title"));
      var find = async function (sel) {
        var e = await api("POST", "/session/" + sid + "/element", { using: "css selector", value: sel });
        return val(e);
      };
      var click = async function (eid) { await api("POST", "/session/" + sid + "/element/" + eid + "/click", {}); };
      var run = async function (src) { return await api("POST", "/session/" + sid + "/execute/sync", { script: src, args: [] }); };
      var romEl = await find("#romInput");
      await api("POST", "/session/" + sid + "/element/" + romEl + "/value", { text: ROM });
      await sleep(1000);
      var nfiles = await run('return document.querySelector("#romInput").files.length');
      console.log("LIVE uploaded files=" + nfiles);
      await click(await find("#startBtn"));
      console.log("LIVE clicked-start");
      var t0 = Date.now(), stats = null;
      for (;;) {
        await sleep(2000);
        stats = await run("return window.ML.stats()");
        console.log("LIVE poll frame=" + (stats && stats.frame) + " running=" + (stats && stats.running));
        if (stats && stats.frame >= MINF) break;
        if (Date.now() - t0 > TMO) { try { const st = await run("return document.querySelector(\"#statusEl\").textContent"); console.log("LIVE statusEl=" + st); const lg = await run("return document.querySelector(\"#logEl\").textContent"); console.log("LIVE logtail=" + String(lg).split("\n").slice(-6).join("|")); const png0 = await api("GET", "/session/" + sid + "/screenshot"); writeFileSync("work/shot-live-timeout.png", Buffer.from(png0, "base64")); console.log("LIVE timeout-shot saved"); } catch (de) { console.log("LIVE diag-err=" + de.message); } throw new Error("TIMEOUT frame=" + (stats && stats.frame)); }
      }
      var fail = [];
      if (!stats.running) fail.push("not-running");
      if (!stats.digest || stats.digest === "0") fail.push("no-digest");
      if (["webgl", "2d"].indexOf(stats.renderer) < 0) fail.push("renderer=" + stats.renderer);
      var touchN = await run('return document.querySelectorAll("#touchPad .tBtn").length');
      if (!(touchN > 0)) fail.push("no-touchmount");
      var ovf = await run("return {sw: document.documentElement.scrollWidth, iw: window.innerWidth}");
      if (ovf.sw > ovf.iw + 1) fail.push("overflow sw=" + ovf.sw + " iw=" + ovf.iw);
      await click(await find("#pauseBtn"));
      await sleep(500);
      var st2 = await run("return window.ML.stats()");
      if (!st2.paused) fail.push("pause-noop");
      await click(await find("#pauseBtn"));
      await sleep(500);
      var st3 = await run("return window.ML.stats()");
      if (st3.paused) fail.push("resume-noop");
      await click(await find("#stopBtn"));
      await sleep(300);
      var st4 = await run("return window.ML.stats()");
      if (st4.running) fail.push("stop-noop");
      await click(await find("#startBtn"));
      await sleep(1500);
      var st5 = await run("return window.ML.stats()");
      if (!st5.running) fail.push("restart-noop");
      var logs = await api("POST", "/session/" + sid + "/log", { type: "browser" });
      var bad = logs.filter(function (e) { return e.level === "SEVERE" || /Uncaught|Failed to load/.test(e.message || ""); });
      if (bad.length > 0) { console.log("CONSOLE-ERRORS:"); for (var b = 0; b < bad.length; b++) console.log(bad[b].message.slice(0, 300)); fail.push("console-errors=" + bad.length); }
      var png = await api("GET", "/session/" + sid + "/screenshot");
      writeFileSync(SHOT, Buffer.from(png, "base64"));
      if (fail.length) throw new Error("LIVE-FAIL " + fail.join(","));
      console.log("LIVE-OK frame=" + stats.frame + " hash=" + stats.hash + " renderer=" + stats.renderer + " digest=" + stats.digest + " touch=" + touchN + " overflow=none shot=" + statSync(SHOT).size + "B");
    } finally {
      await api("DELETE", "/session/" + sid).catch(function () {});
    }
  } finally {
    drv.kill();
    try { execSync(`pkill -f "[c]hrome-live-${process.pid}"`); } catch (x) {}
    try { rmSync(PROF, { recursive: true, force: true }); } catch (x) {}
  }
})().catch(function (e) { console.error("WD-FAIL " + e.message); process.exit(1); });
