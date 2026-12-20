// Run: node parsers.test.js
const assert = require("assert");
const P = require("./parsers.js");

const vtt = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
Alice Smith: Hello everyone

2
00:00:04.500 --> 00:00:06.000
and welcome.

3
01:02.000 --> 01:05.000
Bob: Thanks, glad to be here`;
const v = P.carrySpeaker(P.parseVtt(vtt));
assert.deepStrictEqual(v.map((e) => [e.time, e.speaker, e.text]), [
  ["00:00:01", "Alice Smith", "Hello everyone"],
  ["00:00:04", "Alice Smith", "and welcome."],
  ["00:01:02", "Bob", "Thanks, glad to be here"],
]);

const chat = `10:05:11 From Alice to Everyone: hi all
second line
10:06:00\tBob:\tlink https://x.y/z: ok`;
assert.ok(P.isChatLog(chat));
const c = P.parseChatText(chat);
assert.strictEqual(c.length, 2);
assert.strictEqual(c[0].text, "hi all\nsecond line");
assert.strictEqual(c[0].to, "Everyone");
assert.strictEqual(c[1].speaker, "Bob");
assert.strictEqual(c[1].text, "link https://x.y/z: ok");
assert.ok(!P.isChatLog(vtt));

assert.deepStrictEqual(P.parseLines(["YN", "Yogesh Naik", "00:12:03", "Let's start"]),
  { time: "00:12:03", speaker: "Yogesh Naik", text: "Let's start" });
assert.deepStrictEqual(P.parseLines(["12:03", "just text"]), { time: "12:03", speaker: "", text: "just text" });
assert.strictEqual(P.parseLines(["", " "]), null);

const out = P.formatTxt(v, "Standup", "Transcript");
assert.ok(out.includes("[00:01:02] Bob: Thanks, glad to be here"));
assert.ok(P.formatVtt(v).startsWith("WEBVTT"));
console.log("parsers: all tests passed");

// ---- meeting-level helpers ----
assert.deepStrictEqual(P.parseMeetingDate("Dec 2, 2026 03:28 PM"), { date: "2026-12-02", time: "1528" });
assert.deepStrictEqual(P.parseMeetingDate("Jan 15, 2027 12:05 AM"), { date: "2027-01-15", time: "0005" });
assert.deepStrictEqual(P.parseMeetingDate("Sep 9, 2026 12:00 PM"), { date: "2026-09-09", time: "1200" });
assert.strictEqual(P.parseMeetingDate("garbage"), null);
assert.strictEqual(P.sanitizeName('[Important] Rajan’s: Review/Plan? <x>|"y"'), "[Important] Rajan’s Review Plan x y");
assert.strictEqual(P.sanitizeName("..hidden.."), "hidden");
const meta = { topic: "[Important] Rajan’s Onboarding Proposal Review", dateText: "Dec 2, 2026 03:28 PM" };
assert.strictEqual(P.folderPath(meta), "Zoom Meeting Notes/[Important] Rajan’s Onboarding Proposal Review (2026-12-02)");
assert.ok(P.folderPath(meta, true).endsWith("(2026-12-02 1528)"));
assert.ok(P.folderPath({ topic: "X", dateText: "" }).endsWith("(undated)"));
assert.strictEqual(P.meetingKey(meta), P.meetingKey({ ...meta, topic: "  " + meta.topic.toUpperCase() }));

const data = {
  url: "https://intuit.zoom.us/rec/play/abc", shareUrl: "https://intuit.zoom.us/rec/share/xyz",
  capturedAt: "2026-12-20T10:00:00Z",
  meta: { ...meta, extra: "Shared screen", hub: "Hub", duration: "02:18:10" },
  summary: "Sum text", nextSteps: "1. Do it",
  chapters: [{ start: "00:00", title: "Intro", description: "About intro" }],
  transcript: [{ time: "00:00:01", speaker: "A", text: "hello\nthere" }],
  chat: [{ time: "21:12", speaker: "B", text: "hi" }],
};
const files = P.buildFiles(data);
assert.deepStrictEqual(files.map((f) => f.name), ["meeting.md", "transcript.txt", "chat.txt", "meeting.json"]);
const md = files[0].content;
for (const s of ["# [Important]", "_Shared screen_", "intuit.zoom.us/rec/play/abc", "## Summary", "Sum text", "## Next steps", "### 00:00 - Intro", "About intro"]) assert.ok(md.includes(s), s);
assert.ok(files[1].content.includes("[00:00:01] A: hello there"));
assert.ok(files[2].content.includes("[21:12] B: hi"));
assert.strictEqual(JSON.parse(files[3].content).transcript.length, 1);
assert.ok(!P.buildFiles({ ...data, chat: [] }).some((f) => f.name === "chat.txt"));
assert.strictEqual(P.carrySpeaker([{ time: "21:12", speaker: "", text: "x" }], { normalize: false })[0].time, "21:12");
console.log("meeting helpers: all tests passed");
