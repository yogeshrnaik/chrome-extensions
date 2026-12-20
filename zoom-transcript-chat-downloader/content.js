(() => {
  // After an extension reload the old copy of this script is orphaned (chrome.runtime.id is
  // gone); only skip if a live copy is already running.
  if (window.__zoomTcContent && window.__zoomTcContent.alive()) return;
  window.__zoomTcContent = { alive: () => { try { return !!chrome.runtime.id; } catch (_) { return false; } } };

  const P = window.ZoomTcParsers;
  const S = window.ZoomTcScraper;

  const sendBg = (msg) => chrome.runtime.sendMessage(msg);
  const progress = (stage) => chrome.runtime.sendMessage({ action: "progress", stage }).catch(() => {});

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === "ping") {
      const meta = S.readMeta();
      // Page not rendered yet (no title/date): tell the popup to retry.
      sendResponse({ ok: !!meta.dateText, meta, key: P.meetingKey(meta) });
      return;
    }
    if (msg.action === "scrapeAndSave") {
      (async () => {
        try {
          const data = await S.scrapeMeeting(progress);
          if (!data.transcript.length && !data.summary) {
            return sendResponse({ error: "Nothing found on this page yet. Wait for the recording to finish loading and try again." });
          }
          sendResponse({ record: await sendBg({ action: "save", data }), transcriptSource: data.transcriptSource });
        } catch (err) {
          sendResponse({ error: String((err && err.message) || err) });
        }
      })();
      return true; // async response; keeps running even if the popup closes
    }
  });
})();
