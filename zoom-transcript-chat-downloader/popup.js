const $ = (id) => document.getElementById(id);
const bg = (msg) => chrome.runtime.sendMessage(msg);
let tabId = null;
let key = null;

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

function showRecord(rec) {
  $("notSaved").hidden = !!rec;
  $("saved").hidden = !rec;
  if (!rec) return;
  const c = rec.counts || {};
  $("savedWhen").textContent =
    `${ago(rec.savedAt)} · ${c.transcript ?? "?"} transcript lines, ${c.chat ?? 0} chat messages, ${c.chapters ?? 0} chapters`;
  $("path").textContent = `Downloads/${rec.folder}`;
}

async function renderHistory() {
  const recs = await bg({ action: "list" });
  const box = $("history");
  box.textContent = "";
  if (!recs.length) {
    box.textContent = "Nothing saved yet.";
    return;
  }
  for (const r of recs.slice(0, 15)) {
    const row = document.createElement("div");
    row.className = "hist";
    const info = document.createElement("div");
    const t = document.createElement("b");
    t.textContent = r.meta.topic;
    t.title = r.meta.topic;
    const s = document.createElement("span");
    s.textContent = `${r.meta.dateText} · saved ${ago(r.savedAt)}`;
    info.append(t, s);
    const btn = document.createElement("button");
    btn.className = "secondary";
    btn.textContent = "Show";
    btn.onclick = async () => {
      const res = await bg({ action: "showFolder", key: r.key });
      if (!res.ok) setStatus(`${res.error || "Could not open."}\nDownloads/${res.path || ""}`, true);
    };
    row.append(info, btn);
    box.append(row);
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
  ["save", "rescrape", "resave", "show"].forEach((id) => ($(id).disabled = true));
  setStatus("Reading the page… keep this tab open.");
  const res = await pageMsg({ action: "scrapeAndSave" });
  ["save", "rescrape", "resave", "show"].forEach((id) => ($(id).disabled = false));
  if (!res) return setStatus("Could not reach the page. Reload the Zoom tab and try again.", true);
  if (res.error || (res.record && res.record.error)) return setStatus(res.error || res.record.error, true);
  showRecord(res.record);
  setStatus(`Saved to Downloads/${res.record.folder}`);
  renderHistory();
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "progress") setStatus(`Reading ${msg.stage}…`);
});

async function init() {
  renderHistory();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab && tab.id;
  const page = tabId != null ? await ping() : null;
  if (!page) {
    $("offpage").hidden = false;
    return;
  }
  key = page.key;
  $("current").hidden = false;
  $("topic").textContent = page.meta.topic;
  $("date").textContent = [page.meta.dateText, page.meta.duration, page.meta.hub].filter(Boolean).join(" · ");
  showRecord(await bg({ action: "lookup", key }));
}

$("save").onclick = runScrape;
$("rescrape").onclick = runScrape;
$("show").onclick = async () => {
  const res = await bg({ action: "showFolder", key });
  if (!res.ok) setStatus(`${res.error || "Could not open."}`, true);
};
$("resave").onclick = async () => {
  setStatus("Rewriting files from the stored copy…");
  const rec = await bg({ action: "resave", key });
  if (rec.error) return setStatus(rec.error, true);
  showRecord(rec);
  setStatus(`Files rewritten in Downloads/${rec.folder} (no scraping needed).`);
};

init();
