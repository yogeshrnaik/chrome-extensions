// Service worker: writes each meeting into <chosen folder>/<title> (<date>)/
// (or Downloads/Zoom Meeting Notes/... if the user chose Downloads), and remembers
// what was saved, including the scraped data, in chrome.storage.local so a repeat
// visit never needs to scrape again.
importScripts("parsers.js", "folder.js");
const P = self.ZoomTcParsers;
const F = self.ZoomTcFolder;

const getAll = async () => (await chrome.storage.local.get("meetings")).meetings || {};
const putAll = (meetings) => chrome.storage.local.set({ meetings });

const MSG_PERMISSION =
  "Access to the save folder needs to be re-authorized (open the extension’s settings). The scraped data is kept; use “Re-write files” afterwards.";
const MSG_NOT_CONFIGURED = "Choose where to save first (open the extension popup and set up a folder).";

// ---- destination -----------------------------------------------------------
async function getDestination() {
  const { settings } = await chrome.storage.local.get("settings");
  return (settings && settings.destination) || null; // 'fs' | 'downloads' | null
}

// What the popup needs before it lets the user save.
async function status() {
  const destination = await getDestination();
  if (destination !== "fs") return { destination, permission: destination ? "granted" : null };
  const handle = await F.getHandle();
  if (!handle) return { destination: null, permission: null };
  return { destination, rootName: handle.name, permission: await F.permission(handle, false) };
}

// ---- writing -----------------------------------------------------------------
function writeDownload(path, file) {
  return chrome.downloads.download({
    url: `data:${file.mime};charset=utf-8,${encodeURIComponent(file.content)}`,
    filename: `${path}/${file.name}`,
    conflictAction: "overwrite",
    saveAs: false,
  });
}

// Returns where the files ended up. Throws Error("PERMISSION") / Error("NOT_CONFIGURED").
async function writeAll(folderName, data) {
  const dest = await getDestination();
  if (!dest) throw new Error("NOT_CONFIGURED");
  const files = P.buildFiles(data);

  if (dest === "downloads") {
    const path = `${P.BASE_FOLDER}/${folderName}`;
    const written = [];
    for (const f of files) written.push({ name: f.name, downloadId: await writeDownload(path, f) });
    return { dest, root: "Downloads", files: written };
  }

  const handle = await F.getHandle();
  if (!handle) throw new Error("NOT_CONFIGURED");
  if ((await F.permission(handle, false)) !== "granted") throw new Error("PERMISSION");
  await F.writeFiles(handle, folderName, files);
  return { dest, root: handle.name, files: files.map((f) => ({ name: f.name })) };
}

function friendly(err) {
  if (err.message === "PERMISSION") return MSG_PERMISSION;
  if (err.message === "NOT_CONFIGURED") return MSG_NOT_CONFIGURED;
  return `Could not write the files: ${err.message}`;
}

// ---- records -----------------------------------------------------------------
const nameOf = (rec) => rec.folderName || (rec.folder || "").split("/").pop(); // older records only had `folder`

// Records sent to the popup omit the (large) scraped data.
const slim = (rec) => {
  const { data, ...rest } = rec;
  return {
    ...rest,
    path: rec.dest === "fs" ? `${rec.root}/${nameOf(rec)}` : `Downloads/${rec.folder || `${P.BASE_FOLDER}/${nameOf(rec)}`}`,
    counts: data && { transcript: data.transcript.length, chat: data.chat.length, chapters: data.chapters.length },
  };
};

// Two different meetings with the same title and date get the time appended.
function chooseFolderName(meta, key, all) {
  const plain = P.folderName(meta, false);
  const clash = Object.values(all).some((r) => r.key !== key && nameOf(r) === plain);
  return clash ? P.folderName(meta, true) : plain;
}

async function save(data) {
  const all = await getAll();
  const key = P.meetingKey(data.meta);
  const prev = all[key];
  const now = new Date().toISOString();
  const rec = {
    key,
    folderName: prev ? nameOf(prev) : chooseFolderName(data.meta, key, all),
    dest: null,
    root: null,
    files: [],
    url: data.url,
    meta: data.meta,
    firstSavedAt: prev ? prev.firstSavedAt : now,
    savedAt: now,
    scrapeCount: (prev ? prev.scrapeCount : 0) + 1,
    data,
  };
  // Store the scraped data first so a failed write never loses it.
  all[key] = rec;
  await putAll(all);
  try {
    Object.assign(rec, await writeAll(rec.folderName, data));
  } catch (err) {
    return { error: friendly(err) };
  }
  await putAll(all);
  return slim(rec);
}

async function resaveFromStore(key) {
  const all = await getAll();
  const rec = all[key];
  if (!rec || !rec.data) return { error: "Nothing stored for this meeting." };
  try {
    Object.assign(rec, await writeAll(nameOf(rec), rec.data));
  } catch (err) {
    return { error: friendly(err) };
  }
  rec.rewrittenAt = new Date().toISOString();
  await putAll(all);
  return slim(rec);
}

// Downloads-mode files can be revealed in Finder; a picked folder can't (Chrome hides its full path).
async function showFolder(key) {
  const rec = (await getAll())[key];
  if (!rec) return { error: "Not saved yet." };
  if (rec.dest === "fs") return { ok: false, path: slim(rec).path, error: `Saved in “${slim(rec).path}”. Chrome doesn’t let extensions open it from here.` };
  for (const f of rec.files) {
    const [item] = await chrome.downloads.search({ id: f.downloadId });
    if (item && item.exists) {
      chrome.downloads.show(f.downloadId);
      return { ok: true, path: slim(rec).path };
    }
  }
  chrome.downloads.showDefaultFolder();
  return { ok: false, path: slim(rec).path, error: `Files not found in ${slim(rec).path}. Open that meeting’s recording page and use “Re-write files” to recreate them.` };
}

// Do a record's files still exist? true / false, or undefined when it can't be checked
// (no folder access, or the files were saved to a folder other than the current one).
async function isPresent(rec, handle) {
  if (rec.dest === "fs") {
    if (!handle || handle.name !== rec.root) return undefined;
    if ((await F.permission(handle, false)) !== "granted") return undefined;
    return F.fileExists(handle, nameOf(rec), "meeting.md");
  }
  if (!rec.files.length) return undefined;
  const [item] = await chrome.downloads.search({ id: rec.files[0].downloadId });
  return !!(item && item.exists);
}

// slim record + `present` (files still there?) + `stale` (saved somewhere other than the current location).
async function describe(rec, st, handle) {
  const out = slim(rec);
  const recDest = rec.dest || "downloads";
  out.stale = !!st.destination && (recDest !== st.destination || (recDest === "fs" && rec.root !== st.rootName));
  out.present = await isPresent(rec, handle);
  return out;
}

async function lookup(key) {
  const rec = (await getAll())[key];
  if (!rec) return null;
  const st = await status();
  return describe(rec, st, st.destination === "fs" ? await F.getHandle() : null);
}

// Every saved meeting, each verified against the disk, newest first.
async function list() {
  const st = await status();
  const handle = st.destination === "fs" ? await F.getHandle() : null;
  const recs = Object.values(await getAll()).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return Promise.all(recs.map((r) => describe(r, st, handle)));
}

async function forget(key) {
  const all = await getAll();
  delete all[key];
  await putAll(all);
  return { ok: true };
}

const handlers = {
  status: () => status(),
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
