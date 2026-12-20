// DOM scraping for the Zoom recording page. No chrome.* APIs here, so the same
// file can be pasted into the page console to test it.
(function (root) {
  const P = root.ZoomTcParsers;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel, ctx = document) => ctx.querySelector(sel);
  const qa = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const text = (el) => (el ? (el.innerText || el.textContent || "").trim() : "");

  function fmtDuration(sec) {
    if (!isFinite(sec) || sec <= 0) return "";
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
    return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
  }

  // ---- header / meta ------------------------------------------------------
  function readMeta() {
    const topic = text(q(".recording-topic .topic")) || document.title.replace(/\s*-\s*Zoom\s*$/i, "").trim();
    const extra = text(q(".recording-topic .extra")).replace(/^[-–—]\s*/, "");
    const video = q("video");
    return {
      topic,
      extra,
      dateText: text(q(".info-container-time")),
      hub: text(q(".location-reference")),
      duration: video ? fmtDuration(video.duration) : "",
    };
  }

  function shareUrl() {
    try {
      return new URL(location.href).searchParams.get("originRequestUrl") || "";
    } catch (_) {
      return "";
    }
  }

  // ---- summary / next steps ----------------------------------------------
  // CSS only truncates the visible summary; the full text is already in the DOM.
  function readSummary() {
    const el = q(".summary-wrapper .original") || q(".summary-wrapper .rec-hide") || q(".summary-wrapper .out-wrapper");
    return (el ? el.textContent : "").replace(/\s+\n/g, "\n").trim();
  }

  function readNextSteps() {
    return text(q(".next-step .step-area"));
  }

  // ---- smart chapters -------------------------------------------------------
  // Only the selected chapter's description is rendered, so click each card and
  // read it, then put the video back where it was.
  async function readChapters(onProgress) {
    const cards = qa(".smart-chapter-card");
    if (!cards.length) return [];
    const video = q("video");
    const t0 = video ? video.currentTime : 0;
    const wasPaused = video ? video.paused : true;
    const out = [];
    let prev = "";
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const title = text(q(".chapter-card-title", card));
      const start = text(q(".start-time", card)).replace(/^From\s*/i, "");
      card.click();
      let desc = "";
      for (let tries = 0; tries < 20; tries++) {
        await sleep(100);
        desc = text(q(".smart-chapter-summary"));
        if (desc && desc !== prev) break;
      }
      prev = desc;
      const lines = desc.split("\n");
      if (lines[0] && lines[0].trim() === title) lines.shift();
      out.push({ start, title, description: lines.join("\n").trim() });
      onProgress && onProgress(`chapters ${i + 1}/${cards.length}`);
    }
    if (video) {
      video.currentTime = t0;
      if (wasPaused) video.pause();
    }
    return out;
  }

  // ---- tabs -----------------------------------------------------------------
  async function selectTab(prefix) {
    const tab = qa(".tab-item").find((t) => text(t).toLowerCase().startsWith(prefix));
    if (!tab) return false;
    if (!tab.classList.contains("active-item")) {
      tab.click();
      await sleep(700);
    }
    return true;
  }

  // ---- transcript -------------------------------------------------------------
  // Ask the page's own JS world (inject.js) for the whole list held by the
  // virtual scroller: instant and complete. Resolves null if unavailable.
  function askMainWorld(type, timeout = 1500) {
    return new Promise((resolve) => {
      const id = Math.random().toString(36).slice(2);
      const done = (v) => {
        window.removeEventListener("message", onMsg);
        clearTimeout(timer);
        resolve(v);
      };
      const onMsg = (e) => {
        const d = e.data;
        if (e.source === window && d && d.source === "zoom-tc-inject-reply" && d.id === id) done(d.payload);
      };
      const timer = setTimeout(() => done(null), timeout);
      window.addEventListener("message", onMsg);
      window.postMessage({ source: "zoom-tc-content", type, id }, "*");
    });
  }

  function scrollParent(el) {
    for (let n = el && el.parentElement; n && n !== document.body; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 4) {
        const oy = getComputedStyle(n).overflowY;
        if (oy === "auto" || oy === "scroll" || oy === "hidden" || /scroll/.test(n.className)) return n;
      }
    }
    return null;
  }

  // Generic top-to-bottom harvest for lists that are only partly rendered.
  async function harvestList(itemSel, parseRow, scroller, onProgress) {
    const seen = new Map();
    const harvest = () => {
      const els = qa(itemSel).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      for (const el of els) {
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
    await sleep(300);
    for (let i = 0; i < 20000; i++) {
      harvest();
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) break;
      scroller.scrollTop += Math.max(60, Math.floor(scroller.clientHeight * 0.85));
      await sleep(100);
    }
    await sleep(300);
    harvest();
    scroller.scrollTop = original;
    return Array.from(seen.values());
  }

  function parseTranscriptRow(el) {
    const text_ = text(q(".timeline .text", el)) || text(q(".timeline", el));
    return {
      time: text(q(".user-info-right .time, .time", el)),
      speaker: text(q(".user-name-span", el)),
      text: text_.replace(/\s*\n+\s*/g, " "),
    };
  }

  async function readTranscript(onProgress) {
    await selectTab("audio");
    const fast = await askMainWorld("transcriptItems");
    if (fast && fast.length) return { entries: P.carrySpeaker(fast), source: "page data (instant)" };
    const scroller = q(".transcript-container");
    const rows = await harvestList(".transcript-list-item", parseTranscriptRow, scroller, (n) => onProgress && onProgress(`transcript ${n} lines`));
    return { entries: P.carrySpeaker(rows), source: "scrolled list" };
  }

  // ---- chat ---------------------------------------------------------------------
  function parseChatRow(el) {
    const content = text(q(".message-content .content", el)) || text(q(".message-content", el));
    return {
      time: text(q(".message-header .time", el)),
      speaker: text(q(".message-header .name", el)),
      text: content.replace(/\s*\n+\s*/g, " "),
    };
  }

  async function readChat(onProgress) {
    if (!(await selectTab("chat"))) return [];
    await sleep(300);
    const first = q(".chat-list-item");
    if (!first) return [];
    const rows = await harvestList(".chat-list-item", parseChatRow, scrollParent(first), (n) => onProgress && onProgress(`chat ${n} messages`));
    await selectTab("audio");
    return P.carrySpeaker(rows, { normalize: false });
  }

  // ---- everything -----------------------------------------------------------------
  // Zoom's transcript follows playback until the list is scrolled or the
  // chapter/tab state is changed behind its back. Put everything back the way
  // it was and re-seek so the page resumes following the video.
  function snapshotView() {
    const video = q("video");
    const cards = qa(".smart-chapter-card");
    return {
      t: video ? video.currentTime : 0,
      paused: video ? video.paused : true,
      tab: (qa(".tab-item").find((t) => t.classList.contains("active-item")) || {}).textContent,
      chapter: cards.findIndex((c) => /(^|\s|-)(active|selected|current)(\s|-|$)/.test(c.className)),
    };
  }

  async function restoreView(s) {
    if (s.tab) await selectTab(text({ textContent: s.tab }).toLowerCase().slice(0, 5));
    const cards = qa(".smart-chapter-card");
    if (s.chapter >= 0 && cards[s.chapter]) {
      cards[s.chapter].click();
      await sleep(200);
    }
    const video = q("video");
    if (!video) {
      await askMainWorld("resumeAutoScroll");
      return;
    }
    video.currentTime = Math.max(0, s.t + 0.05);
    await sleep(150);
    video.currentTime = s.t;
    video.dispatchEvent(new Event("seeked"));
    video.dispatchEvent(new Event("timeupdate"));
    if (s.paused) video.pause();
    await sleep(400); // let scroll events from the restore settle first
    await askMainWorld("resumeAutoScroll");
  }

  async function scrapeMeeting(onProgress) {
    const say = (s) => onProgress && onProgress(s);
    const view = snapshotView();
    try {
      return await scrapeBody(say);
    } finally {
      await restoreView(view);
    }
  }

  async function scrapeBody(say) {
    const meta = readMeta();
    say("summary");
    const summary = readSummary();
    const nextSteps = readNextSteps();
    say("chapters");
    const chapters = await readChapters(say);
    say("transcript");
    const t = await readTranscript(say);
    say("chat");
    const chat = await readChat(say);
    return {
      version: 1,
      url: location.href,
      shareUrl: shareUrl(),
      capturedAt: new Date().toISOString(),
      meta,
      summary,
      nextSteps,
      chapters,
      transcript: t.entries,
      transcriptSource: t.source,
      chat,
    };
  }

  root.ZoomTcScraper = { readMeta, scrapeMeeting };
})(typeof self !== "undefined" ? self : this);
