// ML PWA service worker: versioned app-shell + runtime cache.
// Bump VERSION with every shipped frontend change so updates apply.
// Never caches ROM bytes (md/bin/gen) or testrom: packs live in IDB.
var VERSION = "ml-v2";
var SHELL_CACHE = VERSION + "-shell";
var RUNTIME_CACHE = VERSION + "-runtime";
var SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./src/app.js",
  "./src/icons/icon-192.png",
  "./src/icons/icon-512.png",
  "./src/icons/icon-maskable-512.png"
];
self.addEventListener("install", function (e) {
  e.waitUntil((async function () {
    var c = await caches.open(SHELL_CACHE);
    await c.addAll(SHELL).catch(function () {});
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (k) {
      if (k !== SHELL_CACHE && k !== RUNTIME_CACHE) return caches.delete(k);
      return undefined;
    }));
    await self.clients.claim();
  })());
});
function isRomUrl(u) {
  var p = u.pathname;
  if (p.slice(-3) === ".md" || p.slice(-4) === ".bin" || p.slice(-4) === ".gen") return true;
  if (p.slice(-11) === "/testrom.md") return true;
  return false;
}
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (isRomUrl(u)) return;
  if (req.mode === "navigate") {
    e.respondWith((async function () {
      try {
        var net = await fetch(req);
        var c = await caches.open(RUNTIME_CACHE);
        c.put(req, net.clone()).catch(function () {});
        return net;
      } catch (err) {
        var c2 = await caches.open(SHELL_CACHE);
        var hit = await c2.match("./index.html");
        if (hit) return hit;
        throw err;
      }
    })());
    return;
  }
  e.respondWith((async function () {
    var c = await caches.open(RUNTIME_CACHE);
    var hit = await c.match(req);
    if (hit) return hit;
    var net = await fetch(req);
    if (net && (net.status === 200 || net.status === 0)) c.put(req, net.clone()).catch(function () {});
    return net;
  })());
});
