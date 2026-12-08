// src/ui/enhance.js -- ENHANCEMENTS PLACEHOLDER (SPEC D3, owner: sure).
// Big game-changing engine mods get their spec before that work
// (pre-football). This module reserves the menu entry and the registry
// shape with zero fake function.
// Extension points: ENH_MODES (id + title + blurb), openEnhancements(ctn)
// renders the catalog stub; registerEnhancement() is the future hook.
export var ENH_MODES = [
  { id: "none", title: "Stock", blurb: "Unmodified hockey engine (only shipped mode)." }
];
export function enhanceStatus() {
  return { ready: false, reason: "spec-pending", modes: ENH_MODES.map(function (m) { return m.id; }) };
}
export function openEnhancements(ctn) {
  if (ctn) {
    ctn.innerHTML = "";
    var d = document.createElement("div");
    d.textContent = "Enhancements placeholder: spec comes before engine-mod work. Stock engine only.";
    ctn.appendChild(d);
  }
  return enhanceStatus();
}
