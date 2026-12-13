(function () {
  "use strict";
  const DB_NAME = "focal-folio-offline";
  const STORE_NAME = "workspace";
  let dbPromise;
  function open() {
    if (!("indexedDB" in window)) return Promise.resolve(null);
    if (!dbPromise) dbPromise = new Promise((resolve) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
    return dbPromise;
  }
  async function get(key) {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    });
  }
  async function set(key, value) {
    const db = await open();
    if (!db) return false;
    return new Promise((resolve) => {
      const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(value, key);
      request.onsuccess = () => resolve(true);
      request.onerror = () => resolve(false);
    });
  }
  async function remove(key) {
    const db = await open();
    if (!db) return;
    return new Promise((resolve) => {
      const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(key);
      request.onsuccess = () => resolve(); request.onerror = () => resolve();
    });
  }
  window.LocalStore = { get, set, remove };
})();
