// Drives a running check copy of the desktop shell over WebView2's debugging port (started with
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>), as update-check.mjs and
// drive-app.mjs do. Prints facts only: no picture or window title of the real screen is kept.
//   node drive-shell.mjs <port> pages | shell | capture | clips | forget
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../apps/client/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const [port, what = "pages"] = process.argv.slice(2);
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const pages = browser.contexts().flatMap((c) => c.pages());
const find = (file) => pages.find((p) => new URL(p.url()).pathname.endsWith(file));
const invoke = (page, cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [cmd, args]);
const clips = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("foundation-capture");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const rows = await new Promise((res) => (db.transaction("clips").objectStore("clips").getAll().onsuccess = (e) => res(e.target.result)));
    return rows.map((c) => ({ id: c.id, name: c.name, kind: c.kind, width: c.width, height: c.height, mode: c.source.mode, app: c.source.app ?? null, titled: !!c.source.title, scale: c.source.scale }));
  });

const board = find("clipboard.html");
const stage = find("capture.html");
if (what === "pages") console.log(pages.map((p) => p.url()));
if (what === "shell") console.log(await invoke(board, "capture_shell"));
if (what === "clips") console.log(await clips(board));
if (what === "capture") {
  await invoke(board, "capture_start", { kind: "image" });
  await stage.waitForSelector("[data-capture-stage] .cap-screen", { timeout: 8000 });
  await stage.waitForTimeout(700);
  const info = await invoke(stage, "capture_info");
  const view = await stage.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, visible: document.visibilityState, bar: !!document.querySelector("[data-capture-bar]") }));
  console.log({ grabbed: info && { width: info.width, height: info.height, x: info.x, y: info.y, scale: info.scale, windows: info.windows.length, apps: [...new Set(info.windows.map((w) => w.app))] }, view });
  const [cx, cy] = [view.w / 2, view.h / 2];
  await stage.mouse.move(cx - 150, cy - 100);
  await stage.mouse.down();
  await stage.mouse.move(cx, cy, { steps: 5 });
  await stage.mouse.move(cx + 150, cy + 100, { steps: 5 });
  await stage.mouse.up();
  await board.waitForTimeout(1500);
  console.log(await clips(board));
  console.log({ widget: await board.evaluate(() => ({ visible: document.visibilityState, w: innerWidth, h: innerHeight, cards: document.querySelectorAll("[data-clip]").length })) });
}
if (what === "forget") {
  for (const c of await clips(board)) await board.evaluate((id) => document.querySelector(`[data-clip="${id}"] .clip-off`)?.click(), c.id);
  await board.waitForTimeout(600);
  console.log(await clips(board));
  await invoke(board, "clipboard_window", { show: false });
}
await browser.close();
