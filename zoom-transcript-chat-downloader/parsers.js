// Pure parsing/formatting helpers (no DOM). Loaded before content.js and
// unit-tested from Node via parsers.test.js.
(function (root) {
  const TIME_RE = /^\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?$/;

  function vttTimeToLabel(t) {
    // "00:01:23.456" -> "00:01:23"; "01:23.456" -> "00:01:23"
    const clean = t.trim().replace(/,/g, ".").split(".")[0];
    const parts = clean.split(":");
    while (parts.length < 3) parts.unshift("00");
    return parts.map((p) => p.padStart(2, "0")).join(":");
  }

  function splitSpeaker(text) {
    const m = text.match(/^([^:\n]{1,60}):\s+([\s\S]*)$/);
    return m ? { speaker: m[1].trim(), text: m[2].trim() } : { speaker: "", text: text.trim() };
  }

  // WEBVTT -> [{time, speaker, text}]
  function parseVtt(raw) {
    const entries = [];
    const blocks = raw.replace(/\r/g, "").split(/\n{2,}/);
    for (const block of blocks) {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const idx = lines.findIndex((l) => l.includes("-->"));
      if (idx === -1) continue;
      const start = lines[idx].split("-->")[0];
      const body = lines.slice(idx + 1).join(" ");
      if (!body) continue;
      const { speaker, text } = splitSpeaker(body);
      entries.push({ time: vttTimeToLabel(start), speaker, text });
    }
    return entries;
  }

  // Zoom saved-chat text -> [{time, speaker, to, text}]
  // Handles "10:05:11 From A to Everyone: hi" and tab-separated "10:05:11\tA:\thi".
  function parseChatText(raw) {
    const entries = [];
    for (const line of raw.replace(/\r/g, "").split("\n")) {
      if (!line.trim()) continue;
      let m = line.match(/^(\d{1,2}:\d{2}:\d{2})\s+From\s+(.+?)\s+to\s+(.+?)\s*:\s*(.*)$/);
      if (m) {
        entries.push({ time: m[1], speaker: m[2].trim(), to: m[3].trim(), text: m[4] });
        continue;
      }
      m = line.match(/^(\d{1,2}:\d{2}:\d{2})\s+(.+?):\s*\t?\s*(.*)$/);
      if (m) {
        entries.push({ time: m[1], speaker: m[2].trim(), to: "", text: m[3] });
        continue;
      }
      if (entries.length) entries[entries.length - 1].text += "\n" + line;
    }
    return entries;
  }

  function isChatLog(raw) {
    return /^\s*\d{1,2}:\d{2}:\d{2}\s+(From\s+.+?\s+to\s+.+?|[^:\n]+?)\s*:/m.test(raw) && !/^\s*WEBVTT/.test(raw);
  }

  // Break the visible text of a list row into time / speaker / text.
  function parseLines(lines) {
    let l = lines.map((s) => s.trim()).filter(Boolean);
    if (!l.length) return null;
    let time = "";
    const ti = l.findIndex((s) => TIME_RE.test(s));
    if (ti !== -1) {
      time = l[ti];
      l.splice(ti, 1);
    } else {
      const inline = l[0].match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.*)$/);
      if (inline) {
        time = inline[1];
        l[0] = inline[2];
      }
    }
    // Drop avatar initials such as "YN" when real content follows.
    if (l.length >= 3 && /^[A-Z]{1,3}$/.test(l[0])) l.shift();
    if (!l.length) return null;
    let speaker = "";
    let text;
    if (l.length >= 2) {
      speaker = l[0].replace(/:$/, "");
      text = l.slice(1).join("\n");
    } else {
      text = l[0];
    }
    return { time, speaker, text };
  }

  function normalizeTime(t) {
    if (!t) return "";
    const parts = t.split(".")[0].split(":");
    while (parts.length < 3) parts.unshift("00");
    return parts.map((p) => p.padStart(2, "0")).join(":");
  }

  // Zoom omits the name on consecutive lines by the same speaker.
  function carrySpeaker(entries) {
    let last = "";
    return entries.map((e) => {
      if (e.speaker) last = e.speaker;
      return { ...e, speaker: e.speaker || last, time: normalizeTime(e.time) };
    });
  }

  function formatTxt(entries, title, kind) {
    const header = `${title}\n${kind}\n${"=".repeat(Math.min(60, title.length))}\n\n`;
    const body = entries
      .map((e) => {
        const t = e.time ? `[${e.time}] ` : "";
        const who = e.speaker ? `${e.speaker}${e.to ? " → " + e.to : ""}: ` : "";
        return `${t}${who}${e.text}`;
      })
      .join("\n");
    return header + body + "\n";
  }

  function formatVtt(entries) {
    const toTs = (t) => (t || "00:00:00") + ".000";
    const cues = entries.map((e, i) => {
      const next = entries[i + 1] && entries[i + 1].time;
      return `${i + 1}\n${toTs(e.time)} --> ${toTs(next || e.time)}\n${e.speaker ? e.speaker + ": " : ""}${e.text}`;
    });
    return "WEBVTT\n\n" + cues.join("\n\n") + "\n";
  }

  const api = {
    parseVtt, parseChatText, isChatLog, parseLines, carrySpeaker,
    formatTxt, formatVtt, normalizeTime, TIME_RE,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZoomTcParsers = api;
})(typeof self !== "undefined" ? self : this);
