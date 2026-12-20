const $ = (id) => document.getElementById(id);
const F = window.ZoomTcFolder;
const BASE = window.ZoomTcParsers.BASE_FOLDER;

function say(text, isError) {
  $("msg").textContent = text || "";
  $("msg").className = isError ? "err" : "";
}

async function setDestination(destination, extra) {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), destination, ...(extra || {}) } });
}

async function refresh() {
  const { settings } = await chrome.storage.local.get("settings");
  const dest = settings && settings.destination;
  const handle = await F.getHandle();
  let perm = null;
  if (handle) perm = await F.permission(handle, false);
  $("reauth").hidden = !(dest === "fs" && handle && perm !== "granted");
  $("pathCard").hidden = !(dest === "fs" && handle);
  if (!$("pathCard").hidden && document.activeElement !== $("folderPath")) $("folderPath").value = (settings && settings.folderPath) || "";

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
    await setDestination("fs", { folderPath: "" }); // a new folder invalidates the old path
    say(`Saving into “${handle.name}”.`);
  } catch (err) {
    if (err && err.name !== "AbortError") say(String(err.message || err), true);
  }
  $("followAlong").onchange = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), followAlong: $("followAlong").checked } });
};

chrome.storage.local.get("settings").then(({ settings }) => {
  $("followAlong").checked = !settings || settings.followAlong !== false;
});

refresh();
};

$("reauth").onclick = async () => {
  const handle = await F.getHandle();
  if (!handle) return $("followAlong").onchange = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), followAlong: $("followAlong").checked } });
};

chrome.storage.local.get("settings").then(({ settings }) => {
  $("followAlong").checked = !settings || settings.followAlong !== false;
});

refresh();
  const state = await F.permission(handle, true);
  say(state === "granted" ? "Access granted." : "Access was not granted.", state !== "granted");
  $("followAlong").onchange = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), followAlong: $("followAlong").checked } });
};

chrome.storage.local.get("settings").then(({ settings }) => {
  $("followAlong").checked = !settings || settings.followAlong !== false;
});

refresh();
};

$("savePath").onclick = async () => {
  const msg = (t, err) => { $("pathMsg").textContent = t; $("pathMsg").className = err ? "err" : ""; };
  const value = $("folderPath").value.trim().replace(/[\\/]+$/, "");
  const { settings } = await chrome.storage.local.get("settings");
  if (value && !/^(\/|~|[A-Za-z]:[\\/]|\\\\)/.test(value)) return msg("That doesn’t look like a full path (it should start with / or ~ or a drive letter).", true);
  await chrome.storage.local.set({ settings: { ...(settings || {}), folderPath: value } });
  const handle = await F.getHandle();
  const last = value.split(/[\\/]/).pop();
  if (value && handle && last !== handle.name) msg(`Saved, but the path ends in “${last}” while the folder you picked is “${handle.name}”. Check it.`, true);
  else msg(value ? "Path saved." : "Path cleared.");
};

$("downloads").onclick = async () => {
  await setDestination("downloads");
  say(`Saving into Downloads/${BASE}/.`);
  $("followAlong").onchange = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), followAlong: $("followAlong").checked } });
};

chrome.storage.local.get("settings").then(({ settings }) => {
  $("followAlong").checked = !settings || settings.followAlong !== false;
});

refresh();
};

$("followAlong").onchange = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({ settings: { ...(settings || {}), followAlong: $("followAlong").checked } });
};

chrome.storage.local.get("settings").then(({ settings }) => {
  $("followAlong").checked = !settings || settings.followAlong !== false;
});

refresh();
