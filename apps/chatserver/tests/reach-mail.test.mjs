// The emails both servers write are one email. The TypeScript (packages/protocol/src/reach.ts) is the source; the
// ones it writes are kept in reach.json, where src/reach_rules.rs's own test reads them and must write the same.
// From the repository root: `node --test apps/chatserver/tests/reach-mail.test.mjs`; `--write` first, after a change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { reachMail } from "../../../packages/protocol/src/reach.ts";

const file = new URL("reach.json", import.meta.url);
const table = JSON.parse(readFileSync(file, "utf8"));
const links = { name: "Foundation", settingsUrl: "https://chat.example.com/m/settings", offUrl: "https://chat.example.com/off?who=u_1&key=k" };
const url = (seq) => `https://chat.example.com/m/c/ch_1/${seq}`;
const cases = [
  [{ who: "Ada", where: "#plans", why: "mention", url: url(4) }],
  [{ who: '<img src=x>"Ada\' & co', where: "", why: "direct", words: "one\n\n<b>two</b>  \u202ethree", url: url(5) }],
  [{ who: "Ada", where: "", why: "huddle", huddle: "Design review", url: "https://chat.example.com/grid/huddle/b_1/p_1" }],
  Array.from({ length: 8 }, (_, i) => ({ who: "Kai", where: i % 2 ? "#plans" : "", why: i % 2 ? "mention" : "direct", ...(i % 3 ? {} : { words: "word ".repeat(80) }), url: url(i + 1) })),
];
const mails = cases.map((lines) => ({ lines, ...links, ...reachMail(lines, links) }));

if (process.argv.includes("--write")) {
  // the rest of the table stays as people wrote it
  const said = readFileSync(file, "utf8").replaceAll("\r\n", "\n").replace(/,\n {2}"mails": [\s\S]*$/, "\n}\n").replace(/\n}\s*$/, "");
  writeFileSync(file, `${said},\n  "mails": [\n${mails.map((m) => `    ${JSON.stringify(m)}`).join(",\n")}\n  ]\n}\n`);
} else test("the emails kept for the Rust server are the ones the protocol writes", () => assert.deepEqual(table.mails, mails));
