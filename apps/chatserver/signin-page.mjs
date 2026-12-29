// The browser's half of a sign-in looks the same on both servers. Its styles are src/signinPage.css, which Vercel
// builds here on its own; apps/server is bundled into one file, so it carries them as a module written from it.
//   node apps/chatserver/signin-page.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
const css = readFileSync(new URL("src/signinPage.css", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const destination = new URL("../server/src/signinpagecss.ts", import.meta.url);
const module = `/* Generated from apps/chatserver/src/signinPage.css by node apps/chatserver/signin-page.mjs */\nexport const SIGN_IN_CSS = ${JSON.stringify(css)};\n`;
if (process.argv.includes("--check")) {
  if (readFileSync(destination, "utf8").replaceAll("\r\n", "\n") !== module) throw Error("Run node apps/chatserver/signin-page.mjs");
} else writeFileSync(destination, module);
