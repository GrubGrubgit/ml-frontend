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
export function makeMovie(pairs, game, anchorHash) {
  return { app: "ml-movie", v: 1, game: game === "MLF1" ? "MLF1" : "MLH1", frame: pairs.length, anchorHash: anchorHash != null ? String(anchorHash) : null, pads: encodePads(pairs) };
}
export function parseMovie(o) {
  if (!o || o.app !== "ml-movie" || o.v !== 1) throw new Error("movie-format");
  const pairs = decodePads(o.pads);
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
