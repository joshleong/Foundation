#!/usr/bin/env node
/**
 * ChatForm's installed icons, from the one drawing of its mark (apps/client/src/chat/gatherMark.ts) and its colours in
 * tokens.css: the web app's PNGs and the Windows .ico (taskbar, Start menu, desktop). Run it after either changes.
 *
 *   node --import tsx scripts/chatform-icon.mjs
 */
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { CLEAR, MARK_BOX, PERSON, TRIO } from "../apps/client/src/chat/gatherMark.ts";

const file = (p) => new URL(`../${p}`, import.meta.url);
const tokens = readFileSync(file("packages/ui/src/tokens.css"), "utf8");
const colour = (name) => tokens.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))?.[1] ?? (() => { throw new Error(`no ${name} in tokens.css`); })();

const person = (p, more) => `<g transform="translate(${p.x} ${p.y})" ${more}><path d="${PERSON.body}"/><circle cx="${PERSON.head.cx}" cy="${PERSON.head.cy}" r="${PERSON.head.r}"/></g>`;
const [left, right, front] = TRIO;
const box = MARK_BOX.split(" ").map(Number);
/** small, it fills more of its tile and the cut is wider, so it is still three people at 16 px */
const svg = (size) => {
  const small = size <= 32;
  const share = small ? 0.9 : 0.74;
  const k = (100 * share) / box[2];
  const at = (100 - box[2] * k) / 2;
  const cut = CLEAR * (small ? 1.5 : 1);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
    <rect width="100" height="100" rx="22" fill="${colour("--color-chat-paper")}"/>
    <g transform="translate(${at} ${at + 1}) scale(${k}) translate(${-box[0]} ${-box[1]})">
      <mask id="m" maskUnits="userSpaceOnUse" x="-20" y="-50" width="230" height="230"><rect x="-20" y="-50" width="230" height="230" fill="white"/>${person(front, `fill="black" stroke="black" stroke-width="${cut * 2}" stroke-linejoin="round"`)}</mask>
      <g mask="url(#m)">${[left, right].map((p) => person(p, `fill="${colour(p.tone)}"`)).join("")}</g>
      ${person(front, `fill="${colour(front.tone)}"`)}
    </g></svg>`;
};

const browser = await chromium.launch();
const page = await browser.newPage();
const png = async (size) => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${svg(size)}`);
  return page.screenshot({ omitBackground: true });
};
for (const size of [192, 512]) writeFileSync(file(`apps/client/public/icons/chatform-${size}.png`), await png(size));

const sizes = [16, 24, 32, 48, 64, 128, 256];
const frames = [];
for (const s of sizes) frames.push(await png(s));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head[o] = head[o + 1] = s === 256 ? 0 : s;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(frames[i].length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += frames[i].length;
});
writeFileSync(file("apps/client/src-tauri/icons/chatform.ico"), Buffer.concat([head, ...frames]));
await browser.close();
console.log("chatform-192.png, chatform-512.png, chatform.ico");
