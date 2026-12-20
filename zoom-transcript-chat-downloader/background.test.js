// Run: node background.test.js  (background.js against a mocked chrome API)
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
const sandbox = { chrome, self: {}, importScripts: () => {}, console, encodeURIComponent };
sandbox.self = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync("parsers.js", "utf8"), sandbox);
vm.runInContext(fs.readFileSync("background.js", "utf8"), sandbox);

const call = (msg) => new Promise((res) => handler(msg, {}, res));
const mk = (topic, dateText, n = 3) => ({
  url: "u", shareUrl: "", capturedAt: "t", meta: { topic, dateText, extra: "", hub: "", duration: "" },
  summary: "s", nextSteps: "n", chapters: [],
  transcript: Array.from({ length: n }, (_, i) => ({ time: "00:00:0" + i, speaker: "A", text: "l" + i })), chat: [],
});

(async () => {
  assert.strictEqual(await call({ action: "lookup", key: "nope" }), null);

  const d1 = mk("Weekly Sync", "Dec 2, 2026 03:28 PM");
  const r1 = await call({ action: "save", data: d1 });
  assert.strictEqual(r1.folder, "Zoom Recordings/Weekly Sync (2026-12-02)");
  assert.strictEqual(r1.scrapeCount, 1);
  assert.deepStrictEqual(downloads.map((d) => d.filename.split("/").pop()), ["meeting.md", "transcript.txt", "meeting.json"]);
  assert.ok(downloads.every((d) => d.conflictAction === "overwrite"));
  assert.strictEqual(r1.data, undefined); // data is not sent to the popup

  const key = r1.key;
  const found = await call({ action: "lookup", key });
  assert.strictEqual(found.counts.transcript, 3);

  // Re-scrape: same folder, count increments, files overwritten
  const r2 = await call({ action: "save", data: mk("Weekly Sync", "Dec 2, 2026 03:28 PM", 5) });
  assert.strictEqual(r2.folder, r1.folder);
  assert.strictEqual(r2.scrapeCount, 2);
  assert.strictEqual(r2.counts.transcript, 5);

  // Same title + date but a different meeting -> time appended
  const r3 = await call({ action: "save", data: mk("Weekly Sync", "Dec 2, 2026 09:00 AM") });
  assert.strictEqual(r3.folder, "Zoom Recordings/Weekly Sync (2026-12-02 0900)");

  // Re-write from storage: no new scrape data needed
  const before = downloads.length;
  const r4 = await call({ action: "resave", key });
  assert.strictEqual(downloads.length - before, 3);
  assert.ok(r4.rewrittenAt);
  assert.ok(decodeURIComponent(downloads.at(-1).url).includes('"l4"')); // the 5-line version

  // Show folder: found, then files gone
  assert.strictEqual((await call({ action: "showFolder", key })).ok, true);
  chrome.__gone = true;
  const gone = await call({ action: "showFolder", key });
  assert.strictEqual(gone.ok, false);
  assert.strictEqual(shown.at(-1), "default");

  const list = await call({ action: "list" });
  assert.strictEqual(list.length, 2);
  assert.ok(list[0].savedAt >= list[1].savedAt);
  await call({ action: "forget", key });
  assert.strictEqual((await call({ action: "list" })).length, 1);
  console.log("background: all tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
