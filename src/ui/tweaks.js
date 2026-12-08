// src/ui/tweaks.js -- cheats panel (Mutant League Hockey RAM tweaks).
// Built dynamically (no page markup change). Per-frame pins run via the
// host cheatsApply hook while the engine is suspended at the frame edge;
// one-shot writes go straight through the ml_ram_wr export. Wasm only.
// Every MAP entry is verified against mega.c + oracle RAM (see hockey.js).
export function applyTweaks(ex, state, map) {
  if (!ex || typeof ex.ml_ram_wr !== "function") return;
  if (!state || !map) return;
  for (const e of map) {
    if (e.kind === "pin" && state[e.key]) {
      const v = state[e.key + "Val"] != null ? state[e.key + "Val"] : e.value;
      writeBE(ex, e.addr, e.size, v);
    }
  }
}
export function fireShot(ex, entry, value) {
  if (!ex || typeof ex.ml_ram_wr !== "function") return false;
  writeBE(ex, entry.addr, entry.size, value);
  return true;
}
function writeBE(ex, addr, size, value) {
  let v = value | 0;
  for (let i = size - 1; i >= 0; i--) {
    ex.ml_ram_wr((addr + i) >>> 0, v & 255);
    v >>>= 8;
  }
}
function numInput(parent, label, value, min, max, onSet) {
  const lab = document.createElement("label");
  lab.textContent = label + " ";
  const inp = document.createElement("input");
  inp.type = "number"; inp.min = String(min); inp.max = String(max);
  inp.value = String(value); inp.style.width = "64px";
  inp.addEventListener("change", () => {
    let v = Math.round(Number(inp.value));
    if (!(v >= min)) v = min;
    if (v > max) v = max;
    inp.value = String(v);
    onSet(v);
  });
  lab.appendChild(inp);
  parent.appendChild(lab);
  return inp;
}
function checkBox(parent, label, value, onSet) {
  const lab = document.createElement("label");
  const inp = document.createElement("input");
  inp.type = "checkbox"; inp.checked = !!value;
  inp.addEventListener("change", () => onSet(!!inp.checked));
  lab.appendChild(inp);
  lab.appendChild(document.createTextNode(" " + label));
  parent.appendChild(lab);
  return inp;
}
export function buildTweaksPanel(parent, ex0, state, map, getEx) {
  const root = document.createElement("div");
  const exOf = () => (typeof getEx === "function" ? getEx() : ex0);
  for (const e of map) {
    if (e.kind === "pin") {
      let numRef = null;
      checkBox(root, e.label, !!state[e.key], (v) => {
        state[e.key] = v;
        if (v) {
          try {
            const ex = exOf();
            if (ex && ex.ml_ram_rd) {
              let val = 0;
              for (let i = 0; i < e.size; i++) val = (val * 256) + ex.ml_ram_rd((e.addr + i) >>> 0);
              state[e.key + "Val"] = val;
              if (numRef) numRef.value = String(val);
            }
          } catch (err) {}
        }
      });
      if (e.size > 0 && e.max > 1) {
        numRef = numInput(root, e.label + " value", state[e.key + "Val"] != null ? state[e.key + "Val"] : e.value, e.min != null ? e.min : 0, e.max, (v) => { state[e.key + "Val"] = v; });
      }
    } else if (e.kind === "shot") {
      const btn = document.createElement("button");
      btn.textContent = e.label;
      btn.addEventListener("click", () => { fireShot(exOf(), e, state[e.key + "Val"] != null ? state[e.key + "Val"] : e.value); });
      root.appendChild(btn);
      if (e.size > 0 && e.max > 1) {
        numInput(root, "", state[e.key + "Val"] != null ? state[e.key + "Val"] : e.value, e.min != null ? e.min : 0, e.max, (v) => { state[e.key + "Val"] = v; });
      }
    }
  }
  parent.appendChild(root);
  return root;
}
