const $ = (id) => document.getElementById(id);
const buttons = ["both", "transcript", "chat"].map($);
let tabId = null;

function setStatus(text, isError) {
  $("status").textContent = text;
  $("status").className = isError ? "err" : "";
}

function send(msg) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }, (res) => {
      resolve(chrome.runtime.lastError ? null : res);
    });
  });
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab && tab.id;
  const res = tabId != null ? await send({ action: "ping" }) : null;
  if (!res) {
    $("page").textContent = "Open a Zoom recording page (…zoom.us/rec/…) and reload it once.";
    buttons.forEach((b) => (b.disabled = true));
    return;
  }
  $("page").textContent = res.title;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "progress") setStatus(`Reading ${msg.kind}… ${msg.count} lines so far`);
});

buttons.forEach((btn) =>
  btn.addEventListener("click", async () => {
    buttons.forEach((b) => (b.disabled = true));
    setStatus("Working… keep this tab open while the list scrolls.");
    const res = await send({ action: "download", what: btn.id, format: $("format").value });
    buttons.forEach((b) => (b.disabled = false));
    if (!res) return setStatus("Could not reach the page. Reload the Zoom tab and try again.", true);

    const lines = res.results.map((r) =>
      r.error ? `${r.kind}: error – ${r.error}`
      : r.count ? `${r.kind}: ${r.count} lines saved (${r.source})`
      : `${r.kind}: nothing found. Open the ${r.kind} panel in the player, then retry.`
    );
    setStatus(lines.join("\n"), res.results.every((r) => !r.count));
  })
);

init();
