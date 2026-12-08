// src/ui/editor.js -- EDITOR PLACEHOLDER (SPEC D3, owner: sure for now).
// The hockey editor spec comes after hockey ships; this module reserves
// the route, menu entry, and extension points with zero fake function.
// Extension points for the future editor (do NOT build yet):
//   ED_GAMES  - game codes the editor will cover first (hockey first).
//   openEditor(game, ctn) - mounts the real editor; today renders a stub.
//   editorStatus() - machine-readable readiness for gates/headless.
export var ED_GAMES = ["MLH1"];
export function editorStatus() {
  return { ready: false, reason: "spec-pending", games: ED_GAMES.slice() };
}
export function openEditor(game, ctn) {
  var st = editorStatus();
  if (ctn) {
    ctn.innerHTML = "";
    var d = document.createElement("div");
    d.textContent = "Editor placeholder (" + game + "): spec lands after hockey ships. No editing yet.";
    ctn.appendChild(d);
  }
  return st;
}
