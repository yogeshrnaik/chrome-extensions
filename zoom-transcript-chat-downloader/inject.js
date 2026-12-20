// Runs in the page's own JS world (document_start) so it can observe the
// fetch/XHR calls Zoom's player makes. Text responses that look like a VTT
// transcript or a chat log are forwarded to content.js via postMessage.
(() => {
  if (window.__zoomTcHooked) return;
  window.__zoomTcHooked = true;

  const SOURCE = "zoom-tc-inject";
  const MAX_CHARS = 8 * 1024 * 1024;
  const URL_HINT = /transcript|chat|caption|closedcaption|\.vtt|\.srt|\.txt(\?|$)/i;
  const SKIP_TYPE = /^(video|audio|image|font)\//i;

  function looksUseful(url, contentType, text) {
    if (!text) return false;
    if (/^\s*WEBVTT/.test(text.slice(0, 32))) return true;
    if (/text\/vtt/i.test(contentType)) return true;
    return URL_HINT.test(url) && /text|json|octet/i.test(contentType || "text");
  }

  function forward(url, contentType, text) {
    try {
      if (text.length > MAX_CHARS || !looksUseful(url, contentType, text)) return;
      window.postMessage({ source: SOURCE, payload: { url, contentType, text } }, "*");
    } catch (_) {}
  }

  // Bridge for content.js (isolated world can't see Vue internals on DOM nodes):
  // return every row held by the transcript's virtual scroller.
  window.addEventListener("message", (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.source !== "zoom-tc-content") return;
    if (d.type === "resumeAutoScroll") {
      // Zoom's transcript component turns autoScroll off when the list is
      // scrolled by anything but playback; turn it back on.
      let ok = false;
      try {
        const el = document.querySelector(".transcript-container");
        for (let vm = el && el.__vue__; vm; vm = vm.$parent) {
          if (typeof vm.resumeAutoScroll === "function") {
            vm.resumeAutoScroll();
            vm.autoScroll = true;
            ok = true;
            break;
          }
        }
      } catch (_) {}
      window.postMessage({ source: "zoom-tc-inject-reply", id: d.id, payload: ok }, "*");
      return;
    }
    if (d.type !== "transcriptItems") return;
    let payload = null;
    try {
      const el = document.querySelector(".transcript-container");
      const items = el && el.__vue__ && el.__vue__.items;
      if (items && items.length) {
        payload = items
          .map((i) => i && i.item)
          .filter((x) => x && (x.originText || x.renderHTML))
          .map((x) => ({
            time: x.timeStr || String(x.ts || "").split(".")[0],
            speaker: x.username || x.originName || "",
            text: String(x.originText || x.renderHTML).replace(/<[^>]+>/g, "").replace(/\s*\n+\s*/g, " ").trim(),
          }));
      }
    } catch (_) {}
    window.postMessage({ source: "zoom-tc-inject-reply", id: d.id, payload }, "*");
  });

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function (...args) {
      const p = origFetch.apply(this, args);
      try {
        const req = args[0];
        const url = typeof req === "string" ? req : (req && req.url) || "";
        p.then((res) => {
          const ct = res.headers.get("content-type") || "";
          if (SKIP_TYPE.test(ct)) return;
          res.clone().text().then((t) => forward(res.url || url, ct, t)).catch(() => {});
        }).catch(() => {});
      } catch (_) {}
      return p;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.addEventListener("load", () => {
      try {
        const ct = this.getResponseHeader("content-type") || "";
        if (SKIP_TYPE.test(ct)) return;
        if (this.responseType === "" || this.responseType === "text") {
          forward(String(url), ct, this.responseText);
        }
      } catch (_) {}
    });
    return origOpen.call(this, method, url, ...rest);
  };
})();
