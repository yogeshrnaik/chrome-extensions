// Run: node background.test.js  (background.js against a mocked chrome API + fake folder handle)
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

const store = {}, downloads = [], shown = [];
let handler;
const chrome = {
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => Object.assign(store, JSON.parse(JSON.stringify(o))) } },
  downloads: {
    download: async (o) => { downloads.push(o); return downloads.length; },
    search: async ({ id }) => [{ id, exists: !chrome.__gone }],
    show: (id) => shown.push(id),
    showDefaultFolder: () => shown.push("default"),
  },
  runtime: { onMessage: { addListener: (fn) => (handler = fn) } },
};
const sandbox = { chrome, console, encodeURIComponent, importScripts: () => {} };
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ["parsers.js", "folder.js", "background.js"]) vm.runInContext(fs.readFileSync(f, "utf8"), sandbox);

// In-memory stand-in for a FileSystemDirectoryHandle.
function fakeRoot(name) {
  const dirs = new Map();
  const root = {
    name, perm: "granted", dirs,
    async queryPermission() { return root.perm; },
    async requestPermission() { root.perm = "granted"; return "granted"; },
    async getDirectoryHandle(n, o = {}) {
      if (!dirs.has(n)) {
        if (!o.create) throw new Error("NotFound");
        const files = new Map();
        dirs.set(n, {
          files,
          async getFileHandle(fn, fo = {}) {
            if (!files.has(fn)) { if (!fo.create) throw new Error("NotFound"); files.set(fn, { content: "" }); }
            const rec = files.get(fn);
            return { async createWritable() { return { async write(c) { rec.content = c; }, async close() {} }; } };
          },
        });
      }
      return dirs.get(n);
    },
  };
  return root;
}

const call = (msg) => new Promise((res) => handler(msg, {}, res));
const setDest = (destination) => { store.settings = { destination }; };
const mk = (topic, dateText, n = 3) => ({
  url: "u", shareUrl: "", capturedAt: "t", meta: { topic, dateText, extra: "", hub: "", duration: "" },
  summary: "s", nextSteps: "n", chapters: [],
  transcript: Array.from({ length: n }, (_, i) => ({ time: "00:00:0" + i, speaker: "A", text: "l" + i })), chat: [],
});

(async () => {
  // ---- first run: nothing configured ----
  assert.deepStrictEqual(JSON.parse(JSON.stringify(await call({ action: "status" }))), { destination: null, permission: null });
  const blocked = await call({ action: "save", data: mk("Early", "Dec 1, 2026 09:00 AM") });
  assert.ok(/Choose where to save/.test(blocked.error));
  assert.strictEqual(downloads.length, 0);
  // the scraped data is still kept, so it can be written once a destination exists
  const kept = await call({ action: "list" });
  assert.strictEqual(kept.length, 1);
  await call({ action: "forget", key: kept[0].key });

  // ---- Downloads destination ----
  setDest("downloads");
  assert.strictEqual((await call({ action: "status" })).destination, "downloads");
  const r1 = await call({ action: "save", data: mk("Weekly Sync", "Dec 2, 2026 03:28 PM") });
  assert.strictEqual(r1.path, "Downloads/Zoom Meeting Notes/Weekly Sync (2026-12-02)");
  assert.strictEqual(r1.dest, "downloads");
  assert.strictEqual(downloads[0].filename, "Zoom Meeting Notes/Weekly Sync (2026-12-02)/meeting.md");
  assert.ok(downloads.every((d) => d.conflictAction === "overwrite"));
  assert.strictEqual(r1.data, undefined);

  const key = r1.key;
  assert.strictEqual((await call({ action: "lookup", key })).counts.transcript, 3);
  const r2 = await call({ action: "save", data: mk("Weekly Sync", "Dec 2, 2026 03:28 PM", 5) });
  assert.strictEqual(r2.scrapeCount, 2);
  assert.strictEqual(r2.path, r1.path);
  const r3 = await call({ action: "save", data: mk("Weekly Sync", "Dec 2, 2026 09:00 AM") });
  assert.strictEqual(r3.folderName, "Weekly Sync (2026-12-02 0900)");

  const before = downloads.length;
  await call({ action: "resave", key });
  assert.strictEqual(downloads.length - before, 3);
  assert.strictEqual((await call({ action: "showFolder", key })).ok, true);
  chrome.__gone = true;
  assert.strictEqual((await call({ action: "lookup", key })).present, false);
  assert.strictEqual((await call({ action: "showFolder", key })).ok, false);
  chrome.__gone = false;

  // ---- picked-folder destination ----
  const root = fakeRoot("Notes");
  sandbox.ZoomTcFolder.getHandle = async () => root; // folder.js normally reads IndexedDB
  setDest("fs");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(await call({ action: "status" }))), { destination: "fs", rootName: "Notes", permission: "granted" });

  const f1 = await call({ action: "save", data: mk("Design Review", "Dec 3, 2026 10:00 AM", 4) });
  assert.strictEqual(f1.dest, "fs");
  assert.strictEqual(f1.path, "Notes/Design Review (2026-12-03)");
  const dir = root.dirs.get("Design Review (2026-12-03)");
  assert.deepStrictEqual([...dir.files.keys()], ["meeting.md", "transcript.txt", "meeting.json"]);
  assert.ok(dir.files.get("transcript.txt").content.includes("l3"));
  assert.strictEqual((await call({ action: "lookup", key: f1.key })).present, true);
  assert.strictEqual((await call({ action: "showFolder", key: f1.key })).ok, false); // can't reveal a picked folder

  // Permission lost (e.g. after a Chrome restart): save fails but the scraped data is kept
  root.perm = "prompt";
  assert.strictEqual((await call({ action: "status" })).permission, "prompt");
  const lost = await call({ action: "save", data: mk("Retro", "Dec 4, 2026 02:00 PM", 6) });
  assert.ok(/re-authorized/.test(lost.error));
  const retroKey = (await call({ action: "list" })).find((r) => r.meta.topic === "Retro").key;
  assert.strictEqual((await call({ action: "lookup", key: retroKey })).counts.transcript, 6);
  assert.ok((await call({ action: "resave", key: retroKey })).error);
  root.perm = "granted"; // user re-authorizes in settings
  const ok = await call({ action: "resave", key: retroKey });
  assert.strictEqual(ok.path, "Notes/Retro (2026-12-04)");
  assert.ok(root.dirs.get("Retro (2026-12-04)").files.get("transcript.txt").content.includes("l5"));

  // ---- verification of saved meetings (what the popup's history list shows) ----
  const byTopic = async (t) => (await call({ action: "list" })).find((r) => r.meta.topic === t);
  assert.strictEqual((await byTopic("Design Review")).present, true);
  root.dirs.delete("Design Review (2026-12-03)"); // user deletes the folder
  const gone = await byTopic("Design Review");
  assert.strictEqual(gone.present, false);
  assert.strictEqual(gone.stale, false);
  assert.strictEqual((await call({ action: "lookup", key: gone.key })).present, false);
  assert.strictEqual((await call({ action: "resave", key: gone.key })).path, "Notes/Design Review (2026-12-03)");
  assert.strictEqual((await byTopic("Design Review")).present, true);
  // remove a missing record entirely
  root.dirs.delete("Retro (2026-12-04)");
  await call({ action: "forget", key: (await byTopic("Retro")).key });
  assert.strictEqual(await byTopic("Retro"), undefined);

  // Switch to a different folder: older fs records can't be verified there and are flagged stale
  const other = fakeRoot("Elsewhere");
  sandbox.ZoomTcFolder.getHandle = async () => other;
  const moved = await byTopic("Design Review");
  assert.strictEqual(moved.stale, true);
  assert.strictEqual(moved.present, undefined);
  assert.strictEqual((await call({ action: "resave", key: moved.key })).path, "Elsewhere/Design Review (2026-12-03)");
  assert.strictEqual((await byTopic("Design Review")).stale, false);
  assert.strictEqual((await byTopic("Design Review")).present, true);
  // Downloads-mode records are still verified against the downloads database
  chrome.__gone = true;
  assert.strictEqual((await byTopic("Weekly Sync")).present, false);
  chrome.__gone = false;
  sandbox.ZoomTcFolder.getHandle = async () => root;

  // Older records (saved before the rename / destination setting) still resolve
  store.meetings.legacy = { key: "legacy", folder: "Zoom Recordings/Old (2026-01-01)", files: [], meta: { topic: "Old", dateText: "" }, savedAt: "2026-01-01T00:00:00Z", data: mk("Old", "x") };
  const legacy = (await call({ action: "list" })).find((r) => r.key === "legacy");
  assert.strictEqual(legacy.path, "Downloads/Zoom Recordings/Old (2026-01-01)");

  console.log("background: all tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
