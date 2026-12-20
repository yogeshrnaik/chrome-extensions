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
