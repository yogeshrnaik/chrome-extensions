// User-chosen save folder, via the File System Access API.
// The directory handle is kept in IndexedDB (extension origin), so the options
// page (which shows the picker) and the background worker (which writes) share it.
(function (root) {
  const DB = "zoom-meeting-notes";
  const STORE = "handles";
  const KEY = "root";

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function tx(mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
    });
  }

  const setHandle = (h) => tx("readwrite", (s) => s.put(h, KEY));
  const getHandle = () => tx("readonly", (s) => s.get(KEY));
  const clearHandle = () => tx("readwrite", (s) => s.delete(KEY));

  // 'granted' | 'prompt' | 'denied'. requestPermission needs a user gesture.
  async function permission(handle, request) {
    const opts = { mode: "readwrite" };
    let state = await handle.queryPermission(opts);
    if (state !== "granted" && request) state = await handle.requestPermission(opts);
    return state;
  }

  // Writes (and overwrites) files into <root>/<folderName>/.
  async function writeFiles(rootHandle, folderName, files) {
    const dir = await rootHandle.getDirectoryHandle(folderName, { create: true });
    for (const f of files) {
      const fh = await dir.getFileHandle(f.name, { create: true });
      const w = await fh.createWritable();
      await w.write(f.content);
      await w.close();
    }
  }

  async function fileExists(rootHandle, folderName, fileName) {
    try {
      const dir = await rootHandle.getDirectoryHandle(folderName);
      await dir.getFileHandle(fileName);
      return true;
    } catch (_) {
      return false;
    }
  }

  root.ZoomTcFolder = { setHandle, getHandle, clearHandle, permission, writeFiles, fileExists };
})(typeof self !== "undefined" ? self : this);
