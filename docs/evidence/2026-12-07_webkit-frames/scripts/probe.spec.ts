// temporary probe (plan webkit-frames): far-out pan and zoom under one change at a time
import { test, expect, type Page } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";
test.use({ browserName: "webkit", headless: false, deviceScaleFactor: 2 });
const MESHY = `http://127.0.0.1:${process.env.E2E_MESHY_PORT ?? "4445"}`;
const W = 1440, H = 900;
const NAMES = ["Kuro", "Mochi", "Taro", "Hana", "Pip", "Wren", "Sora", "Kai", "Nori", "Yuki", "Ume", "Rin"];
const VARIANTS: Record<string, string> = JSON.parse(process.env.PROBE_VARIANTS ?? "{}");
async function frames(page: Page, label: string, act: () => Promise<void>) {
  await page.evaluate(() => {
    const w = window as any;
    const me = (w.__wfOn = (w.__wfOn || 0) + 1);
    w.__wf = []; w.__hist = {}; w.__js = 0; w.__wheel = 0; w.__mut = 0;
    if (!w.__patched) {
      w.__patched = true;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb: FrameRequestCallback) => raf((t) => { const a = performance.now(); try { cb(t); } finally { w.__js += performance.now() - a; } });
      new MutationObserver((m) => { w.__mut += m.length; const fr = w.__wf.length; for (const x of m) { const t = x.target as HTMLElement; const k = x.type + (x.attributeName ? ":" + x.attributeName : "") + " @ " + (typeof t.className === "string" && t.className ? "." + t.className.split(" ").slice(0, 2).join(".") : t.nodeName); (w.__hist[k] ??= []).push(fr); } }).observe(document.body, { subtree: true, childList: true, attributes: true });
    }
    let last = performance.now();
    const tick = (now: number) => { if (w.__wfOn !== me) return; w.__wf.push(now - last); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await act();
  const seconds = (Date.now() - t0) / 1000;
  const o = await page.evaluate(() => { const w = window as any; w.__wfOn++; return { f: w.__wf.slice(1), js: w.__js, mut: w.__mut, hist: w.__hist }; });
  console.log("HIST " + label + "\n" + Object.entries(o.hist as Record<string, number[]>).sort((a, b) => b[1].length - a[1].length).slice(0, 22).map(([k, v]) => `  ${v.length} ${k}  frames ${[...new Set(v)].slice(0, 12).join(",")}`).join("\n"));
  const s = [...o.f].sort((a: number, b: number) => a - b);
  const q = (k: number) => Math.round(s[Math.min(s.length - 1, Math.floor(k * s.length))] * 10) / 10;
  const r = { label, fps: Math.round((s.length / seconds) * 10) / 10, p50: q(0.5), p95: q(0.95), max: q(1), longPct: Math.round((s.filter((x: number) => x > 25).length / Math.max(1, s.length)) * 1000) / 10, jsMs: Math.round(o.js), mutations: o.mut, longAt: o.f.map((x: number, i: number) => (x > 25 ? i : -1)).filter((i: number) => i >= 0).slice(0, 14).join(",") };
  console.log(JSON.stringify(r));
  return r;
}
test("probe", async ({ browser }) => {
  test.setTimeout(900_000);
  const { context, page } = await person(browser, "Wren WebKit", "wren.webkit@normal.dev");
  await page.setViewportSize({ width: W, height: H });
  const made = await context.request.post(`${CLIENT}/api/characters/studio`);
  const studio = ((await made.json()) as { id: string }).id;
  const png = await (await context.request.get(`${MESHY}/_png`)).body();
  for (let i = 0; i < 12; i++) await context.request.post(`${CLIENT}/api/boards/${studio}/characters/inspiration?set=Abstract&name=ref-${i}.png`, { headers: { "content-type": "image/png" }, data: png });
  for (let i = 0; i < 11; i++) await context.request.post(`${CLIENT}/api/boards/${studio}/characters`, { data: { name: NAMES[i], set: "abstract", form: "mesh", identity: `${NAMES[i]} is a small round creature.`, refs: [], height: 0.6 } });
  await page.goto(`/?board=${studio}`);
  await waitLive(page);
  await expect(page.locator("[data-pipe-node]")).not.toHaveCount(0, { timeout: 20_000 });
  await settle(page, 3000);
  await page.mouse.move(W / 2, H / 2);
  const pan = (n: number, step: number) => async () => { for (let i = 0; i < n; i++) { await page.mouse.wheel(Math.floor(i / 30) % 2 ? -step : step, Math.floor(i / 45) % 2 ? -step / 2 : step / 2); await page.waitForTimeout(16); } };
  const zoom = async () => { await page.keyboard.down("Control"); for (let i = 0; i < 120; i++) { await page.mouse.wheel(0, i < 60 ? 6 : -6); await page.waitForTimeout(16); } await page.keyboard.up("Control"); };
  if (process.env.PROBE_FIRST) await page.addStyleTag({ content: process.env.PROBE_FIRST });
  if (process.env.PROBE_JS) await page.evaluate(process.env.PROBE_JS);
  await settle(page, 1500);
  const tag = process.env.PROBE_NAME ?? "base";
  await frames(page, `${tag} | zoom 1`, zoom); await settle(page, 800);
  await frames(page, `${tag} | zoom 2`, zoom); await settle(page, 800);
  await page.locator(".grid-viewport").click({ position: { x: 20, y: H - 60 } });
  await page.keyboard.press("0");
  await settle(page, 2000);
  await frames(page, `${tag} | far pan 1`, pan(150, 30));
  await frames(page, `${tag} | far pan 2`, pan(150, 30));
  await context.close();
});
