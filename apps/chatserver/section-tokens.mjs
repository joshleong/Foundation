// Vercel builds apps/chatserver independently of the npm workspace.
import { readFileSync, writeFileSync } from "node:fs";
const sheet = readFileSync(new URL("../../packages/ui/src/tokens.css", import.meta.url), "utf8").replaceAll("\r\n","\n");
const start = sheet.indexOf("@property --night");
const end = sheet.indexOf("html .f-day {", start);
if (start < 0 || end < 0) throw Error("Check the shared token boundaries.");
const destination = new URL("src/sectionTokens.css", import.meta.url);
const css = "/* Generated from packages/ui/src/tokens.css by node apps/chatserver/section-tokens.mjs */\n" + sheet.slice(start, end);
if (process.argv.includes("--check")) {
  if (readFileSync(destination, "utf8").replaceAll("\r\n","\n") !== css) throw Error("Run node apps/chatserver/section-tokens.mjs");
} else writeFileSync(destination, css);
