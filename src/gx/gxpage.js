// src/gx/gxpage.js -- dev test page controller for the GX core (gx.html).
// NOT part of the shipped shell: plain boot + pads + canvas + audio.
import { DualPadBus } from "../input/bus.js";
import { attachKeyboardPort, KEYMAP_P1_DEFAULT, KEYMAP_P2_DEFAULT } from "../input/keyboard.js";
import { GxHost } from "./gx.js";
const bus = new DualPadBus();
attachKeyboardPort(bus.p1, () => KEYMAP_P1_DEFAULT);
attachKeyboardPort(bus.p2, () => KEYMAP_P2_DEFAULT);
const canvas = document.getElementById("gxCanvas");
const statusEl = document.getElementById("gxStatus");
const host = new GxHost(canvas);
let frames = 0, t0 = 0, running = false, raf = 0;
function loop() {
  if (!running) return;
  const m = bus.masks();
  host.setPads(m[0], m[1]);
  host.frame();
  frames++;
  if (frames % 60 === 0) {
    const dt = (performance.now() - t0) / 1000;
    statusEl.textContent = "gx frame=" + frames + " fps=" + (60 / dt).toFixed(1);
    t0 = performance.now();
  }
  raf = requestAnimationFrame(loop);
}
async function bootFile(f) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const info = await host.boot(bytes);
  statusEl.textContent = "gx boot ok " + info.w + "x" + info.h + " hw=" + info.hw;
  document.title = "GX-READY " + info.w + "x" + info.h;
}
document.getElementById("gxRom").addEventListener("change", (e) => {
  if (e.target.files[0]) bootFile(e.target.files[0]).catch((err) => { statusEl.textContent = "boot fail: " + err.message; });
});
document.getElementById("gxStart").addEventListener("click", () => {
  if (!host.inst || running) return;
  try { host.actx.resume(); } catch (e) {}
  running = true; frames = 0; t0 = performance.now();
  document.title = "GX-RUNNING";
  raf = requestAnimationFrame(loop);
});
document.getElementById("gxStop").addEventListener("click", () => {
  running = false; cancelAnimationFrame(raf);
  document.title = "GX-STOPPED frame=" + frames;
});
