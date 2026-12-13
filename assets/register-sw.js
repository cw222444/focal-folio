"use strict";
if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname))) {
  const scriptUrl = document.currentScript?.src;
  if (scriptUrl) {
    const root = new URL("../", scriptUrl);
    navigator.serviceWorker.register(new URL("service-worker.js", root), { scope: root.pathname }).catch(() => {});
  }
}
