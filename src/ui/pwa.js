// src/ui/pwa.js -- install prompt wiring. Thin UI only.
export function wireInstall(btn, log) {
  var deferred = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    try { e.preventDefault(); } catch (err) {}
    deferred = e;
    if (btn) btn.hidden = false;
    if (log) log("install available");
  });
  function install() {
    if (!deferred) return Promise.resolve("unavailable");
    deferred.prompt();
    return deferred.userChoice.then(function (r) {
      deferred = null;
      if (btn) btn.hidden = true;
      if (log) log("install " + r.outcome);
      return r.outcome;
    });
  }
  if (btn) btn.addEventListener("click", function () {
    install().catch(function (e) { if (log) log("install err " + e.message); });
  });
  window.ML = window.ML || {};
  window.ML.install = install;
  window.ML.pwa = function () {
    return {
      sw: ("serviceWorker" in navigator),
      controlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
      installable: !!deferred
    };
  };
}
