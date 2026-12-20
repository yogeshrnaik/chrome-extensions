const $ = (id) => document.getElementById(id);
const bg = (msg) => chrome.runtime.sendMessage(msg);
$("resave").defaultTitle = $("resave").title;
const ACTIONS = ["save", "rescrape", "resave", "show"];
let tabId = null;
let key = null;
let canSave = false;
let currentRec = null;
let folderPath = ""; // optional full path of the picked folder (settings page)

// Full path of a meeting's folder, if we can know it: picked-folder records saved in the
// current folder, with a path entered in settings.
function pathFor(rec) {
  if (!rec || rec.dest !== "fs" || rec.stale || !folderPath || !rec.folderName) return null;
  return `${folderPath.replace(/[\\/]+$/, "")}/${rec.folderName}`;
}

async function copyPath(rec) {
  const path = pathFor(rec);
  if (!path) return;
  await navigator.clipboard.writeText(path);
  setStatus(`Copied: ${path}`);
}


function setStatus(text, isError) {
  $("status").textContent = text;
  $("status").className = isError ? "err" : "";
}

function ago(iso) {
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 48) return `${Math.round(mins / 60)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function pageMsg(msg) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }, (res) => resolve(chrome.runtime.lastError ? null : res));
  });
}

const setBusy = (busy) => ACTIONS.forEach((id) => ($(id).disabled = busy || !canSave));

function showRecord(rec) {
  $("notSaved").hidden = !!rec;
  $("saved").hidden = !rec;
  if (!rec) return;
  const c = rec.counts || {};
  $("savedWhen").textContent =
    `${ago(rec.savedAt)} · ${c.transcript ?? "?"} transcript lines, ${c.chat ?? 0} chat messages, ${c.chapters ?? 0} chapters`;
  $("path").textContent = rec.path;
  $("missing").hidden = rec.present !== false || !!rec.stale;
  $("stale").hidden = !rec.stale;
  $("resave").textContent = rec.stale ? "Write to current folder" : "Re-write files";
  $("resave").title = rec.stale
    ? "USE WHEN: you changed the save folder and want this meeting there.\n\nWrites the files into your current folder from the copy stored in the extension. Instant. Does not read the page."
    : $("resave").defaultTitle;
  $("show").hidden = rec.dest === "fs"; // Chrome can't reveal a picked folder
  currentRec = rec;
  $("copyPath").hidden = !pathFor(rec);
}

// Each saved meeting is verified against the disk by the background worker; offer a fix per row.
async function renderHistory() {
  const recs = await bg({ action: "list" });
  const box = $("history");
  box.textContent = "";
  if (!recs.length) {
    box.textContent = "Nothing saved yet.";
    $("fixAll").hidden = true;
    return;
  }
  const needsWrite = recs.filter((r) => r.present === false || r.stale);
  $("fixAll").hidden = !needsWrite.length;
  $("fixAll").textContent = `Re-write ${needsWrite.length} from stored copy`;
  $("fixAll").title = "Recreates the files of every meeting below that is missing or saved elsewhere, using the copies stored in the extension. No recording page needed.";
  $("fixAll").onclick = async () => {
    $("fixAll").disabled = true;
    setStatus(`Rewriting ${needsWrite.length} meeting(s)…`);
    for (const r of needsWrite) {
      const res = await bg({ action: "resave", key: r.key });
      if (res.error) { setStatus(res.error, true); break; }
    }
    $("fixAll").disabled = false;
    init();
  };

  for (const r of recs.slice(0, 15)) {
    const row = document.createElement("div");
    row.className = "hist";
    const info = document.createElement("div");
    const t = document.createElement("b");
    t.textContent = r.meta.topic;
    t.title = r.path;
    const s = document.createElement("span");
    s.textContent = `${r.meta.dateText} · saved ${ago(r.savedAt)}`;
    const note = document.createElement("span");
    note.style.display = "block";
    if (r.present === false) {
      note.className = "warn";
      note.textContent = "⚠ files missing";
    } else if (r.stale) {
      note.className = "warn";
      note.textContent = "saved in another location";
    } else if (r.present === true) {
      note.className = "ok";
      note.textContent = "✓ files found";
    }
    info.append(t, s, note);

    const acts = document.createElement("div");
    acts.className = "acts";
    const addBtn = (label, title, fn) => {
      const btn = document.createElement("button");
      btn.className = "secondary";
      btn.textContent = label;
      btn.title = title;
      btn.onclick = fn;
      acts.append(btn);
    };
    if (r.present === false || r.stale) {
      addBtn(
        r.stale && r.present !== false ? "Write here" : "Re-write",
        "Recreates the files in your current save location from the copy stored in the extension. No recording page needed.",
        async () => {
          const res = await bg({ action: "resave", key: r.key });
          if (res.error) setStatus(res.error, true);
          init();
        }
      );
    }
    if (r.present === false) {
      addBtn("Remove", "Forget this record (the files are already gone). You can save the meeting again from its recording page.", async () => {
        await bg({ action: "forget", key: r.key });
        init();
      });
    }
    if (pathFor(r) && r.present !== false) {
      addBtn("Copy path", pathFor(r), () => copyPath(r));
    }
    if (r.present === true && r.dest !== "fs") {
      addBtn("Show", "Reveal the saved files in Finder.", async () => {
        const res = await bg({ action: "showFolder", key: r.key });
        if (!res.ok) setStatus(res.error || "Could not open.", true);
      });
    }
    row.append(info, acts);
    box.append(row);
  }
}

const ZOOM_REC = /^https?:\/\/[^/]*\.(zoom\.us|zoomgov\.com)\/rec\//;

// Tabs opened before the extension was (re)loaded have no content script. Inject it now
// (activeTab covers the tab the popup was opened on), so no manual reload is needed.
async function injectIfNeeded(tab) {
  if (!tab || !ZOOM_REC.test(tab.url || "")) return false;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["inject.js"], world: "MAIN" });
    await chrome.scripting.executeScript({ target: { tabId }, files: ["parsers.js", "scraper.js", "content.js"] });
    return true;
  } catch (_) {
    return false;
  }
}

async function ping() {
  for (let i = 0; i < 5; i++) {
    const res = await pageMsg({ action: "ping" });
    if (res === null) return null; // not a Zoom recording tab / needs reload
    if (res.ok) return res;
    await new Promise((r) => setTimeout(r, 600)); // page still rendering
  }
  return null;
}

async function runScrape() {
  setBusy(true);
  setStatus("Reading the page… keep this tab open.");
  const res = await pageMsg({ action: "scrapeAndSave" });
  setBusy(false);
  if (!res) return setStatus("Could not reach the page. Reload the Zoom tab and try again.", true);
  const err = res.error || (res.record && res.record.error);
  if (err) return setStatus(err, true);
  showRecord(res.record);
  setStatus(`Saved to ${res.record.path}`);
  renderHistory();
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "progress") setStatus(`Reading ${msg.stage}…`);
});

// Decide which panel to show based on where (and whether) saving is configured.
async function init() {
  const st = await bg({ action: "status" });
  $("setup").hidden = !!st.destination;
  $("reauth").hidden = !(st.destination === "fs" && st.permission !== "granted");
  $("reauthText").textContent = `Chrome needs you to confirm access to “${st.rootName || "your folder"}” again.`;
  $("where").textContent = !st.destination ? "not set up" : st.destination === "fs" ? `folder “${st.rootName}”` : "Downloads/Zoom Meeting Notes";
  canSave = !!st.destination && st.permission === "granted";
  folderPath = ((await chrome.storage.local.get("settings")).settings || {}).folderPath || "";
  $("pathHint").hidden = !(st.destination === "fs" && !folderPath);
  renderHistory();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab && tab.id;
  let page = tabId != null ? await ping() : null;
  if (!page && (await injectIfNeeded(tab))) page = await ping();
  if (!page) {
    const onZoom = tab && ZOOM_REC.test(tab.url || "");
    $("offpage").textContent = onZoom
      ? "Couldn’t read this recording page yet. Wait for it to finish loading, or reload the tab, then reopen this popup."
      : "Open a Zoom recording page (…zoom.us/rec/play/…) to save it. Previously saved meetings are listed below.";
    $("offpage").hidden = false;
    return;
  }
  $("offpage").hidden = true;
  key = page.key;
  $("current").hidden = !st.destination;
  $("topic").textContent = page.meta.topic;
  $("date").textContent = [page.meta.dateText, page.meta.duration, page.meta.hub].filter(Boolean).join(" · ");
  showRecord(await bg({ action: "lookup", key }));
  setBusy(false);
}

$("save").onclick = runScrape;
$("rescrape").onclick = runScrape;
$("show").onclick = async () => {
  const res = await bg({ action: "showFolder", key });
  if (!res.ok) setStatus(res.error || "Could not open.", true);
};
$("resave").onclick = async () => {
  setStatus("Rewriting files from the stored copy…");
  const rec = await bg({ action: "resave", key });
  if (rec.error) return setStatus(rec.error, true);
  showRecord(rec);
  setStatus(`Files rewritten in ${rec.path} (no scraping needed).`);
};

// Setup / settings. The folder picker can't run inside a popup (it closes when the
// dialog takes focus), so it lives on the options page.
const openSettings = () => chrome.runtime.openOptionsPage();
$("chooseFolder").onclick = openSettings;
$("pathLink").onclick = (e) => { e.preventDefault(); openSettings(); };
$("copyPath").onclick = () => copyPath(currentRec);
$("openSettings").onclick = openSettings;
chrome.storage.local.get("settings").then(({ settings }) => {
  $("followAlong").checked = !settings || settings.followAlong !== false;
});
$("followAlong").onchange = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), followAlong: $("followAlong").checked } });
};
$("settingsLink").onclick = (e) => { e.preventDefault(); openSettings(); };
$("useDownloads").onclick = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), destination: "downloads" } });
  init();
};

// Coming back from the settings tab: refresh.
chrome.storage.onChanged.addListener((changes) => { if (changes.settings) init(); });

init();
