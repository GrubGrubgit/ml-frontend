// src/input/movie.js -- input movies: record / share / replay.
// Recording is free: host.padLog stores [p1,p2] per consumed edge.
// A movie = {app,v,game,frame,pads} with pads base64 (2B/frame, ~7KB/min).
// Replay = fresh spawn + fast-forward (same determinism proof as save/load).
export function encodePads(pairs) {
  const n = pairs.length;
  const b = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { b[i * 2] = pairs[i][0] & 255; b[i * 2 + 1] = pairs[i][1] & 255; }
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}
export function decodePads(b64) {
  const s = atob(String(b64));
  if (s.length % 2) throw new Error("movie-length");
  const o = [];
  for (let i = 0; i < s.length; i += 2) o.push([s.charCodeAt(i) & 255, s.charCodeAt(i + 1) & 255]);
  return o;
}
export function encodePads2(pairs) {
  const n = pairs.length;
  const b = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = pairs[i][0] & 4095, c = pairs[i][1] & 4095;
    b[i * 4] = a & 255; b[i * 4 + 1] = (a >> 8) & 15;
    b[i * 4 + 2] = c & 255; b[i * 4 + 3] = (c >> 8) & 15;
  }
  let t = "";
  for (let i = 0; i < b.length; i++) t += String.fromCharCode(b[i]);
  return btoa(t);
}
export function decodePads2(b64) {
  const s = atob(String(b64));
  if (s.length % 4) throw new Error("movie-length");
  const o = [];
  for (let i = 0; i < s.length; i += 4) o.push([(s.charCodeAt(i) | (s.charCodeAt(i + 1) << 8)) & 4095, (s.charCodeAt(i + 2) | (s.charCodeAt(i + 3) << 8)) & 4095]);
  return o;
}
export function makeMovie(pairs, game, anchorHash) {
  return { app: "ml-movie", v: 2, game: game === "MLF1" ? "MLF1" : "MLH1", frame: pairs.length, anchorHash: anchorHash != null ? String(anchorHash) : null, pads: encodePads2(pairs) };
}
export function parseMovie(o) {
  if (!o || o.app !== "ml-movie" || (o.v !== 1 && o.v !== 2)) throw new Error("movie-format");
  const pairs = o.v === 2 ? decodePads2(o.pads) : decodePads(o.pads);
  if (pairs.length !== o.frame) throw new Error("movie-length");
  if (!pairs.length) throw new Error("movie-empty");
  return { pairs, frame: o.frame, game: o.game === "MLF1" ? "MLF1" : "MLH1", anchorHash: o.anchorHash != null ? String(o.anchorHash) : null };
}
export async function replayMovie(host, pairs, onProgress) {
  const n = pairs.length;
  let i = 0, last = -1;
  while (i < n) {
    const a = pairs[i][0], b = pairs[i][1];
    let j = i;
    while (j < n && pairs[j][0] === a && pairs[j][1] === b) j++;
    await host.go(j - i, a, b);
    i = j;
    if (onProgress) {
      const pc = Math.floor(i * 10 / n);
      if (pc !== last) { last = pc; try { onProgress(i, n); } catch (e) {} }
    }
  }
  return host.frame();
}

// One-tap JSON download (trap/bug reports). Browser anchor -> Downloads.
export function downloadJson(obj, fname) {
  var text = JSON.stringify(obj);
  var blob = new Blob([text], { type: "application/json" });
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return { fname: fname, via: "browser" };
}
