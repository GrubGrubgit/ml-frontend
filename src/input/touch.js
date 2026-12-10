// src/input/touch.js -- P1-first touch pad (both orientations, multitouch).
// Forked from BM touch (fused 3x3 cross, thumb-roll via elementFromPoint,
// per-pointerId tracking, .pressed highlight, trusted-gesture vibrate).
// Genesis bits: cross = U/D/L/R, round A/B/C + STA (start) + SEL (mode).
// Mounts on P1 by default; usable while P2 is on BT/keyboard. ASCII labels
// (no glyph escapes) keep the file bridge-safe.
import { ML_UP, ML_DOWN, ML_LEFT, ML_RIGHT, ML_A, ML_B, ML_C, ML_START, ML_X, ML_Y, ML_Z, ML_MODE } from "./bus.js";
export function mountTouch(padBus, parent, opts) {
  opts = opts || {};
  var tsize = Number(opts.size);
  if (!isFinite(tsize)) tsize = 1;
  tsize = Math.max(0.5, Math.min(2, tsize));
  var topa = (opts.opacity == null) ? 1 : Number(opts.opacity);
  if (!isFinite(topa)) topa = 1;
  topa = Math.max(0.2, Math.min(1, topa));
  var AL = function (base) { return (Math.round(base * topa * 100) / 100).toFixed(2); };
  const st = document.createElement("style");
  st.textContent = "#touchPad .tBtn.pressed{background:rgba(200,200,80,0.75);}";
  document.head.appendChild(st);
  const root = document.createElement("div");
  root.id = "touchPad";
  root.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:60;" +
    "display:flex;justify-content:space-between;align-items:flex-end;" +
    "gap:min(2vw,10px);padding:14px 6px calc(26px + env(safe-area-inset-bottom, 0px));" +
    "pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;";
  const CELL = "min(" + (15 * tsize) + "vw," + Math.round(60 * tsize) + "px)";
  const face = "pointer-events:auto;touch-action:none;box-sizing:border-box;" +
    "border:2px solid rgba(200,200,210," + AL(0.6) + ");background:rgba(60,60,70," + AL(0.55) + ");" +
    "color:#eee;-webkit-tap-highlight-color:transparent;padding:0;";
  const mkBtn = (name, label, bit, css) => {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.className = "tBtn";
    el.setAttribute("data-btn", name);
    el.setAttribute("data-bit", String(bit));
    el.style.cssText = face + css;
    return el;
  };
  const dir = document.createElement("div");
  dir.id = "tDir";
  dir.style.cssText = "display:grid;grid-template-columns:" + CELL + " " + CELL + " " + CELL + ";" +
    "grid-template-rows:" + CELL + " " + CELL + " " + CELL + ";pointer-events:none;";
  const spacer = () => {
    const d = document.createElement("div");
    d.style.cssText = "pointer-events:none;";
    return d;
  };
  const dbtn = "width:" + CELL + ";height:" + CELL + ";margin:-0.5px;font:bold 20px monospace;";
  const dirs = {};
  dirs.up = mkBtn("up", "U", ML_UP, dbtn + "border-radius:12px 12px 0 0;");
  dirs.left = mkBtn("left", "L", ML_LEFT, dbtn + "border-radius:12px 0 0 12px;");
  dirs.right = mkBtn("right", "R", ML_RIGHT, dbtn + "border-radius:0 12px 12px 0;");
  dirs.down = mkBtn("down", "D", ML_DOWN, dbtn + "border-radius:0 0 12px 12px;");
  const pivot = document.createElement("div");
  pivot.style.cssText = "width:" + CELL + ";height:" + CELL + ";margin:-0.5px;position:relative;" +
    "background:rgba(60,60,70," + AL(0.9) + ");border:2px solid rgba(200,200,210," + AL(0.6) + ");box-sizing:border-box;" +
    "pointer-events:auto;";
  const nub = document.createElement("div");
  nub.style.cssText = "position:absolute;left:50%;top:50%;width:36%;height:36%;" +
    "transform:translate(-50%,-50%);border-radius:50%;background:rgba(160,160,160,0.5);" +
    "pointer-events:none;";
  pivot.appendChild(nub);
  dir.appendChild(spacer()); dir.appendChild(dirs.up); dir.appendChild(spacer());
  dir.appendChild(dirs.left); dir.appendChild(pivot); dir.appendChild(dirs.right);
  dir.appendChild(spacer()); dir.appendChild(dirs.down); dir.appendChild(spacer());
  const mid = document.createElement("div");
  mid.style.cssText = "display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;flex:none;";
  const right = document.createElement("div");
  right.style.cssText = "display:flex;flex-direction:column;gap:8px;align-items:flex-end;pointer-events:none;flex:none;";
  const xyzRow = document.createElement("div");
  xyzRow.style.cssText = "display:flex;gap:10px;align-items:flex-end;pointer-events:none;flex:none;";
  const abcRow = document.createElement("div");
  abcRow.style.cssText = "display:flex;gap:10px;align-items:flex-end;pointer-events:none;flex:none;";
  right.appendChild(xyzRow);
  right.appendChild(abcRow);
  const BTN = "min(" + (17 * tsize) + "vw," + Math.round(74 * tsize) + "px)";
  const els = {};
  const defs = [
    ["x", "X", ML_X, "width:min(" + (13 * tsize) + "vw," + Math.round(54 * tsize) + "px);height:34px;border-radius:17px;font:bold 12px monospace;", xyzRow],
    ["y", "Y", ML_Y, "width:min(" + (13 * tsize) + "vw," + Math.round(54 * tsize) + "px);height:34px;border-radius:17px;font:bold 12px monospace;", xyzRow],
    ["z", "Z", ML_Z, "width:min(" + (13 * tsize) + "vw," + Math.round(54 * tsize) + "px);height:34px;border-radius:17px;font:bold 12px monospace;", xyzRow],
    ["sel", "M", ML_MODE, "width:min(" + (13 * tsize) + "vw," + Math.round(54 * tsize) + "px);height:40px;border-radius:20px;font:bold 12px monospace;", mid],
    ["start", "S", ML_START, "width:min(" + (13 * tsize) + "vw," + Math.round(54 * tsize) + "px);height:40px;border-radius:20px;font:bold 12px monospace;", mid],
    ["c", "C", ML_C, "width:" + BTN + ";height:" + BTN + ";border-radius:50%;font:bold 22px monospace;", abcRow],
    ["b", "B", ML_B, "width:" + BTN + ";height:" + BTN + ";border-radius:50%;font:bold 22px monospace;", abcRow],
    ["a", "A", ML_A, "width:" + BTN + ";height:" + BTN + ";border-radius:50%;font:bold 22px monospace;", abcRow]
  ];
  const bits = { up: ML_UP, down: ML_DOWN, left: ML_LEFT, right: ML_RIGHT, sel: ML_MODE, start: ML_START, c: ML_C, b: ML_B, a: ML_A, x: ML_X, y: ML_Y, z: ML_Z };
  for (const d of defs) {
    const el = mkBtn(d[0], d[1], d[2], d[3]);
    el.setAttribute("data-btn", d[0]);
    els[d[0]] = el;
    d[4].appendChild(el);
  }
  for (const k of ["up", "down", "left", "right"]) els[k] = dirs[k];
  root.appendChild(dir);
  root.appendChild(mid);
  root.appendChild(right);
  (parent || document.body).appendChild(root);
  const byPointer = new Map();
  const buzz = (m, e) => {
    try {
      if (m && (!e || e.isTrusted) && typeof navigator.vibrate === "function") navigator.vibrate(8);
    } catch (err) {}
  };
  const recompute = () => {
    let m = 0;
    byPointer.forEach((name) => { m |= bits[name] || 0; });
    padBus.setSource("touch", m);
  };
  const press = (btn, on) => {
    const el = els[btn];
    if (!el) return;
    try { el.classList.toggle("pressed", on); } catch (err) {}
  };
  const btnFromPoint = (x, y) => {
    try {
      const el = document.elementFromPoint(x, y);
      const b = el && el.closest ? el.closest("[data-btn]") : null;
      return b && root.contains(b) ? b.getAttribute("data-btn") : null;
    } catch (err) { return null; }
  };
  const start = (e) => {
    const t = e.target && e.target.closest ? e.target.closest("[data-btn]") : null;
    if (!t || !root.contains(t)) return;
    e.preventDefault();
    const name = t.getAttribute("data-btn");
    const prev = byPointer.get(e.pointerId);
    if (prev !== undefined && prev !== name) press(prev, false);
    byPointer.set(e.pointerId, name);
    press(name, true);
    buzz(1, e);
    recompute();
    try { t.setPointerCapture(e.pointerId); } catch (err) {}
  };
  const move = (e) => {
    if (!byPointer.has(e.pointerId)) return;
    if (e.cancelable) e.preventDefault();
    const under = btnFromPoint(e.clientX, e.clientY);
    if (under && under !== byPointer.get(e.pointerId)) {
      press(byPointer.get(e.pointerId), false);
      byPointer.set(e.pointerId, under);
      press(under, true);
      buzz(1, e);
      recompute();
    }
  };
  const end = (e) => {
    const cur = byPointer.get(e.pointerId);
    if (cur === undefined) return;
    press(cur, false);
    byPointer.delete(e.pointerId);
    recompute();
  };
  root.addEventListener("pointerdown", start);
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerup", end);
  root.addEventListener("pointercancel", end);
  root.addEventListener("lostpointercapture", end);
  root.addEventListener("contextmenu", (e) => e.preventDefault());
  return {
    root: root,
    pad: dir,
    dirs: dirs,
    buttons: els,
    unmount: () => {
      root.removeEventListener("pointerdown", start);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", end);
      root.removeEventListener("pointercancel", end);
      root.removeEventListener("lostpointercapture", end);
      st.remove();
      root.remove();
      padBus.clearSource("touch");
    }
  };
}
