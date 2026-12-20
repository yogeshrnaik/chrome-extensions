const $ = (id) => document.getElementById(id);
const F = window.ZoomTcFolder;
const BASE = window.ZoomTcParsers.BASE_FOLDER;

function say(text, isError) {
  $("msg").textContent = text || "";
  $("msg").className = isError ? "err" : "";
}

async function setDestination(destination) {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), destination } });
}

async function refresh() {
  const { settings } = await chrome.storage.local.get("settings");
  const dest = settings && settings.destination;
  const handle = await F.getHandle();
  let perm = null;
  if (handle) perm = await F.permission(handle, false);
  $("reauth").hidden = !(dest === "fs" && handle && perm !== "granted");

  if (dest === "fs" && handle) {
    $("current").textContent = `Folder “${handle.name}”, access: ${perm}`;
  } else if (dest === "downloads") {
    $("current").textContent = `Downloads/${BASE}/`;
  } else {
    $("current").textContent = "Not set up yet. Choose a folder to start saving.";
  }
}

$("choose").onclick = async () => {
  try {
    const handle = await showDirectoryPicker({ id: "zoom-meeting-notes", mode: "readwrite", startIn: "documents" });
    await F.setHandle(handle);
    await setDestination("fs");
    say(`Saving into “${handle.name}”.`);
  } catch (err) {
    if (err && err.name !== "AbortError") say(String(err.message || err), true);
  }
  refresh();
};

$("reauth").onclick = async () => {
  const handle = await F.getHandle();
  if (!handle) return refresh();
  const state = await F.permission(handle, true);
  say(state === "granted" ? "Access granted." : "Access was not granted.", state !== "granted");
  refresh();
};

$("downloads").onclick = async () => {
  await setDestination("downloads");
  say(`Saving into Downloads/${BASE}/.`);
  refresh();
};

refresh();
