"use strict";
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  const scriptUrl = document.currentScript?.src;
  if (scriptUrl) {
    const root = new URL("../", scriptUrl);
    navigator.serviceWorker.register(new URL("service-worker.js", root), { scope: root.pathname }).catch(() => {});
  }
}
