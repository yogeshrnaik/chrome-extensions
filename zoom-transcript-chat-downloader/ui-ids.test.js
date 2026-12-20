// Run: node ui-ids.test.js
// Every element id a page script looks up with $("id") must exist in its HTML,
// otherwise the popup/options page throws "Cannot set properties of null" at runtime.
const assert = require("assert");
const fs = require("fs");

for (const [html, js] of [["popup.html", "popup.js"], ["options.html", "options.js"]]) {
  const ids = new Set([...fs.readFileSync(html, "utf8").matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set([...fs.readFileSync(js, "utf8").matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]));
  const missing = [...used].filter((id) => !ids.has(id));
  assert.deepStrictEqual(missing, [], `${js} uses ids missing from ${html}: ${missing.join(", ")}`);
}
console.log("ui ids: all present");
