// P0 test server: serves frontend/ static + /testrom.md from ML_ROM env. TEST ONLY.
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const ROM = process.env.ML_ROM;
const MIME = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm",
  ".json": "application/json", ".png": "image/png" };
http.createServer((q, s) => {
  const u = new URL(q.url, "http://x").pathname;
  if (u === "/favicon.ico") { s.writeHead(204); s.end(); return; }
  if (u === "/testrom.md") {
    if (!ROM) { s.writeHead(500); s.end("no ML_ROM"); return; }
    s.writeHead(200, { "Content-Type": "application/octet-stream" });
    fs.createReadStream(ROM).pipe(s);
    return;
  }
  const f = path.normalize(path.join(ROOT, u === "/" ? "/tools/p0_page.html" : u));
  if (!f.startsWith(ROOT)) { s.writeHead(403); s.end(); return; }
  fs.readFile(f, (e, d) => {
    if (e) { s.writeHead(404); s.end("nf"); return; }
    s.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
    s.end(d);
  });
}).listen(8901, () => console.log("P0-SERVE 8901"));
