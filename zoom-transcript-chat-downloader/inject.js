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
