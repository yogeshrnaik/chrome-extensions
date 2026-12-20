// Service worker: writes each meeting into Downloads/Zoom Recordings/<title> (<date>)/
// and remembers what was saved (including the scraped data) in chrome.storage.local,
// so a repeat visit never needs to scrape again.
importScripts("parsers.js");
const P = self.ZoomTcParsers;

const getAll = async () => (await chrome.storage.local.get("meetings")).meetings || {};
const putAll = (meetings) => chrome.storage.local.set({ meetings });

// Records sent to the popup omit the (large) scraped data.
const slim = (rec) => {
  const { data, ...rest } = rec;
  return { ...rest, counts: data && { transcript: data.transcript.length, chat: data.chat.length, chapters: data.chapters.length } };
};

function writeFile(folder, file) {
  return chrome.downloads.download({
    url: `data:${file.mime};charset=utf-8,${encodeURIComponent(file.content)}`,
    filename: `${folder}/${file.name}`,
    conflictAction: "overwrite",
    saveAs: false,
  });
}

async function writeAll(folder, data) {
  const files = [];
  for (const f of P.buildFiles(data)) files.push({ name: f.name, downloadId: await writeFile(folder, f) });
  return files;
}

// Two different meetings with the same title and date get the time appended.
function chooseFolder(meta, key, all) {
  const plain = P.folderPath(meta, false);
  const clash = Object.values(all).some((r) => r.key !== key && r.folder === plain);
  return clash ? P.folderPath(meta, true) : plain;
}

async function save(data) {
  const all = await getAll();
  const key = P.meetingKey(data.meta);
  const prev = all[key];
  const folder = prev ? prev.folder : chooseFolder(data.meta, key, all);
  const files = await writeAll(folder, data);
  all[key] = {
    key,
    folder,
    files,
    url: data.url,
    meta: data.meta,
    firstSavedAt: prev ? prev.firstSavedAt : new Date().toISOString(),
    savedAt: new Date().toISOString(),
    scrapeCount: (prev ? prev.scrapeCount : 0) + 1,
    data,
  };
  await putAll(all);
  return slim(all[key]);
}

async function resaveFromStore(key) {
  const all = await getAll();
  const rec = all[key];
  if (!rec || !rec.data) return { error: "Nothing stored for this meeting." };
  rec.files = await writeAll(rec.folder, rec.data);
  rec.rewrittenAt = new Date().toISOString();
  await putAll(all);
  return slim(rec);
}

async function showFolder(key) {
  const rec = (await getAll())[key];
  if (!rec) return { error: "Not saved yet." };
  for (const f of rec.files) {
    const [item] = await chrome.downloads.search({ id: f.downloadId });
    if (item && item.exists) {
      chrome.downloads.show(f.downloadId);
      return { ok: true, path: rec.folder };
    }
  }
  // Files were moved or deleted since saving.
  chrome.downloads.showDefaultFolder();
  return { ok: false, path: rec.folder, error: "Files not found where they were saved. Use “Re-write files” to recreate them." };
}

async function lookup(key) {
  const rec = (await getAll())[key];
  return rec ? slim(rec) : null;
}

async function list() {
  return Object.values(await getAll())
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .map(slim);
}

async function forget(key) {
  const all = await getAll();
  delete all[key];
  await putAll(all);
  return { ok: true };
}

const handlers = {
  save: (m) => save(m.data),
  lookup: (m) => lookup(m.key),
  list: () => list(),
  showFolder: (m) => showFolder(m.key),
  resave: (m) => resaveFromStore(m.key),
  forget: (m) => forget(m.key),
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const h = handlers[msg.action];
  if (!h) return;
  h(msg).then(sendResponse, (err) => sendResponse({ error: String((err && err.message) || err) }));
  return true;
});
