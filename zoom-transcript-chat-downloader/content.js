(() => {
  if (window.__zoomTcContent) return;
  window.__zoomTcContent = true;

  const P = window.ZoomTcParsers;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- network captures from inject.js --------------------------------
  const captured = [];
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.source !== "zoom-tc-inject") return;
    captured.push(e.data.payload);
  });

  // ---- panel / list discovery -----------------------------------------
  const SELECTORS = {
    transcript: [
      ".transcript-list-item",
      '[class*="transcript-list-item"]',
      '[class*="transcript-item"]',
      '[class*="transcript"] [role="listitem"]',
      '[class*="transcript"] li',
    ],
    chat: [
      '[class*="chat-list-item"]',
      '[class*="chat-item"]',
      '[class*="chat-message"]',
      '[class*="chat"] [role="listitem"]',
      '[class*="chat"] li',
    ],
  };

  function queryItems(kind) {
    for (const sel of SELECTORS[kind]) {
      let els = Array.from(document.querySelectorAll(sel));
      // keep only innermost matches so nested wrappers don't duplicate rows
      els = els.filter((el) => !els.some((o) => o !== el && el.contains(o)));
      els = els.filter((el) => (el.innerText || "").trim());
      if (els.length) return els;
    }
    return [];
  }

  function scrollParent(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 4) return n;
    }
    return null;
  }

  async function openPanel(kind) {
    const re = new RegExp(`^${kind}(\\s*\\(\\d+\\))?$`, "i");
    const cands = document.querySelectorAll('[role="tab"], button, a, li, [class*="tab"]');
    for (const el of cands) {
      const label = ((el.getAttribute("aria-label") || el.innerText || "") + "").trim();
      if (label.length < 30 && re.test(label)) {
        el.click();
        await sleep(700);
        return true;
      }
    }
    return false;
  }

  function parseRow(el) {
    const pick = (sel) => el.querySelector(sel);
    const nameEl = pick('[class*="user-name"], [class*="speaker"], [class*="sender"], [class*="username"]');
    const timeEl = pick('[class*="time"]');
    const textEl = pick('[class*="content"], [class*="message-text"], [class*="text"]');
    const separate =
      nameEl && textEl && !textEl.contains(nameEl) && !nameEl.contains(textEl) && (!timeEl || !textEl.contains(timeEl));
    if (separate) {
      const text = textEl.innerText.trim();
      if (text) {
        return {
          time: timeEl ? timeEl.innerText.trim() : "",
          speaker: nameEl.innerText.trim().replace(/:$/, ""),
          text,
        };
      }
    }
    return P.parseLines((el.innerText || "").split("\n"));
  }

  // Walk the (possibly virtualized) list top-to-bottom collecting unique rows.
  async function scrapeList(kind, onProgress) {
    let items = queryItems(kind);
    if (!items.length && (await openPanel(kind))) items = queryItems(kind);
    if (!items.length) return [];

    const scroller = scrollParent(items[0]);
    const seen = new Map();
    const harvest = () => {
      for (const el of queryItems(kind)) {
        const row = parseRow(el);
        if (!row || !row.text) continue;
        const key = `${row.time}|${row.speaker}|${row.text}`;
        if (!seen.has(key)) seen.set(key, row);
      }
      onProgress && onProgress(seen.size);
    };

    if (!scroller) {
      harvest();
      return Array.from(seen.values());
    }

    const original = scroller.scrollTop;
    scroller.scrollTop = 0;
    await sleep(350);
    for (let i = 0; i < 20000; i++) {
      harvest();
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      if (atEnd) break;
      scroller.scrollTop += Math.max(60, Math.floor(scroller.clientHeight * 0.8));
      await sleep(140);
    }
    await sleep(400);
    harvest();
    scroller.scrollTop = original;
    return Array.from(seen.values());
  }

  // ---- data sources -----------------------------------------------------
  async function fetchTrackVtt() {
    for (const track of document.querySelectorAll("track[src]")) {
      try {
        const res = await fetch(track.src, { credentials: "include" });
        const text = await res.text();
        if (/^\s*WEBVTT/.test(text)) return text;
      } catch (_) {}
    }
    return null;
  }

  async function getTranscript(onProgress) {
    const vtt = captured.slice().reverse().find((c) => /^\s*WEBVTT/.test(c.text));
    if (vtt) {
      const entries = P.parseVtt(vtt.text);
      if (entries.length) return { entries: P.carrySpeaker(entries), source: "network capture (VTT)" };
    }
    const trackText = await fetchTrackVtt();
    if (trackText) {
      const entries = P.parseVtt(trackText);
      if (entries.length) return { entries: P.carrySpeaker(entries), source: "<track> element (VTT)" };
    }
    const rows = await scrapeList("transcript", onProgress);
    return { entries: P.carrySpeaker(rows), source: "page scrape" };
  }

  async function getChat(onProgress) {
    const log = captured.slice().reverse().find((c) => P.isChatLog(c.text) && /chat/i.test(c.url));
    if (log) {
      const entries = P.parseChatText(log.text);
      if (entries.length) return { entries: P.carrySpeaker(entries), source: "network capture (chat file)" };
    }
    const rows = await scrapeList("chat", onProgress);
    return { entries: P.carrySpeaker(rows), source: "page scrape" };
  }

  // ---- download ---------------------------------------------------------
  function baseName() {
    const t = (document.title || "zoom-recording").replace(/\s*-\s*Zoom\s*$/i, "");
    return t.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "zoom-recording";
  }

  function saveFile(name, mime, content) {
    const url = URL.createObjectURL(new Blob([content], { type: mime + ";charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function emit(kind, result, format) {
    const title = baseName();
    const label = kind === "chat" ? "Chat" : "Transcript";
    const file = `${title} - ${label.toLowerCase()}`;
    if (format === "json") {
      saveFile(`${file}.json`, "application/json", JSON.stringify({ title, kind, entries: result.entries }, null, 2));
    } else if (format === "vtt" && kind === "transcript") {
      saveFile(`${file}.vtt`, "text/vtt", P.formatVtt(result.entries));
    } else {
      saveFile(`${file}.txt`, "text/plain", P.formatTxt(result.entries, title, label));
    }
  }

  function progress(kind) {
    return (n) => chrome.runtime.sendMessage({ action: "progress", kind, count: n }).catch?.(() => {});
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === "ping") {
      sendResponse({ ok: true, captured: captured.length, title: baseName() });
      return;
    }
    if (msg.action !== "download") return;
    (async () => {
      const kinds = msg.what === "both" ? ["transcript", "chat"] : [msg.what];
      const results = [];
      for (const kind of kinds) {
        try {
          const r = kind === "chat" ? await getChat(progress(kind)) : await getTranscript(progress(kind));
          if (r.entries.length) emit(kind, r, msg.format);
          results.push({ kind, count: r.entries.length, source: r.source });
        } catch (err) {
          results.push({ kind, count: 0, error: String(err && err.message || err) });
        }
      }
      sendResponse({ ok: true, results });
    })();
    return true; // async response
  });
})();
