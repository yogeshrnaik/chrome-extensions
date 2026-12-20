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
  // Pass {normalize:false} to keep times verbatim (chat times are clock-style).
  function carrySpeaker(entries, opts) {
    const normalize = !opts || opts.normalize !== false;
    let last = "";
    return entries.map((e) => {
      if (e.speaker) last = e.speaker;
      return { ...e, speaker: e.speaker || last, time: normalize ? normalizeTime(e.time) : e.time || "" };
    });
  }

  // ---- meeting-level helpers (folder naming, memory key, output files) ----
  const BASE_FOLDER = "Zoom Meeting Notes";

  function sanitizeName(s) {
    return String(s || "")
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[.\s]+|[.\s]+$/g, "")
      .slice(0, 80)
      .trim();
  }

  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  // "Dec 2, 2026 03:28 PM" -> { date: "2026-12-02", time: "1528" }
  function parseMeetingDate(text) {
    const m = String(text || "").match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?/i);
    if (!m) return null;
    const mon = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mon === -1) return null;
    let hh = m[4] ? parseInt(m[4], 10) : 0;
    const ap = (m[6] || "").toUpperCase();
    if (ap === "PM" && hh < 12) hh += 12;
    if (ap === "AM" && hh === 12) hh = 0;
    const p2 = (n) => String(n).padStart(2, "0");
    return { date: `${m[3]}-${p2(mon + 1)}-${p2(m[2])}`, time: `${p2(hh)}${m[5] || "00"}` };
  }

  // Stable identity of a meeting, independent of the (rotating) play URL token.
  function meetingKey(meta) {
    return `${(meta.topic || "").trim()}|${(meta.dateText || "").trim()}`.toLowerCase();
  }

  // "<title> (<date>)": the per-meeting folder name.
  function folderName(meta, withTime) {
    const d = parseMeetingDate(meta.dateText);
    const name = sanitizeName(meta.topic) || "Zoom meeting";
    const stamp = d ? `${d.date}${withTime ? " " + d.time : ""}` : "undated";
    return `${name} (${stamp})`;
  }

  // Path used when saving under Downloads (extensions can't write elsewhere).
  function folderPath(meta, withTime) {
    return `${BASE_FOLDER}/${folderName(meta, withTime)}`;
  }

  function formatMeetingMd(data) {
    const m = data.meta;
    const rows = [
      ["Recording", data.url],
      data.shareUrl && ["Share link", data.shareUrl],
      ["Date / time", m.dateText],
      m.duration && ["Duration", m.duration],
      m.hub && ["Location", m.hub],
      ["Captured", data.capturedAt],
    ].filter(Boolean);
    const out = [`# ${m.topic}`];
    if (m.extra) out.push(`_${m.extra}_`);
    out.push("", rows.map(([k, v]) => `- **${k}:** ${v}`).join("\n"));
    if (data.summary) out.push("", "## Summary", "", data.summary);
    if (data.nextSteps) out.push("", "## Next steps", "", data.nextSteps);
    if (data.chapters && data.chapters.length) {
      out.push("", "## Smart chapters");
      for (const c of data.chapters) {
        out.push("", `### ${c.start || "--:--"} - ${c.title}`);
        if (c.description) out.push("", c.description);
      }
    }
    out.push("", "## Files", "", `- transcript.txt (${data.transcript.length} lines)`);
    if (data.chat.length) out.push(`- chat.txt (${data.chat.length} messages)`);
    out.push("- meeting.json (everything above, machine-readable)");
    return out.join("\n") + "\n";
  }

  // The set of files written into the meeting's folder. meeting.md is first so
  // "show in folder" reveals the overview.
  function buildFiles(data) {
    const title = data.meta.topic;
    const oneLine = (e) => ({ ...e, text: String(e.text).replace(/\s*\n+\s*/g, " ") });
    const files = [
      { name: "meeting.md", mime: "text/markdown", content: formatMeetingMd(data) },
      { name: "transcript.txt", mime: "text/plain", content: formatTxt(data.transcript.map(oneLine), title, "Transcript") },
    ];
    if (data.chat.length) {
      files.push({ name: "chat.txt", mime: "text/plain", content: formatTxt(data.chat.map(oneLine), title, "Chat") });
    }
    files.push({ name: "meeting.json", mime: "application/json", content: JSON.stringify(data, null, 2) });
    return files;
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
    sanitizeName, parseMeetingDate, meetingKey, folderName, folderPath, formatMeetingMd, buildFiles, BASE_FOLDER,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZoomTcParsers = api;
})(typeof self !== "undefined" ? self : this);
