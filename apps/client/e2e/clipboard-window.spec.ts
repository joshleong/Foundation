/**
 * The clipboard's own window (2026-12-28), in a real browser with a stand-in for the desktop shell, which says what
 * the real one says: that it stands on glass, that its clips leave as files, that other devices answer a search.
 *  - at rest the bar is one row of marks; its options, the screens and the devices unfold under it, one at a time;
 *  - every tab can be reached at every width, and the picked one keeps its name;
 *  - opening Send searches the network, says how far it is, and lists Foundation before other apps; a name typed picks
 *    among them, an address typed is asked by itself;
 *  - a picture dropped or pasted is kept, one let go on the board it came from is not kept twice, and one pulled off
 *    leaves by the shell's own drag;
 *  - it is grown before the browser's picker is asked for and while an area is pulled, and given back after; Esc calls
 *    the area off and leaves the window (2026-12-30, evidence in docs/evidence/2026-12-30_record-area/);
 *  - Control is asked, followed and stopped in a section of its own that can be put away, and its history is there;
 *    what it says has a window at the bottom left (2026-12-30, evidence in docs/evidence/2026-12-31_control/);
 *  - its options unfold in one movement, with every button on the bar in its place; its arrow puts the window away and
 *    its cross quits, asking first where more than the clipboard would go (2026-12-31, evidence in
 *    docs/evidence/2026-12-31_clipboard-bar/);
 *  - on the brightest desktop the words keep their contrast.
 * Evidence: docs/evidence/2026-12-28_clipboard-window/.
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-28_clipboard-window";
mkdirSync(SHOTS, { recursive: true });
const ROOM = "../../docs/evidence/2026-12-30_record-area";
mkdirSync(ROOM, { recursive: true });
const CONTROL = "../../docs/evidence/2026-12-31_control";
mkdirSync(CONTROL, { recursive: true });
const BAR = "../../docs/evidence/2026-12-31_clipboard-bar";
mkdirSync(BAR, { recursive: true });

type Shell = { calls: Array<[string, unknown]>; emit(event: string, payload: unknown): void; land(dropped: boolean): void };
const shellOf = (page: Page) => page.evaluate(() => (window as unknown as { shell: Shell }).shell.calls);

/** a desktop shell that has everything, and does nothing: what the page asks of it is written down */
async function standIn(page: Page, { night = true, glass = true, control = false }: { night?: boolean; glass?: boolean; control?: boolean } = {}) {
  await page.addInitScript(
    ([night, glass, control]) => {
      localStorage.setItem("foundation-night", night ? "1" : "0");
      const heard = new Map<number, (e: unknown) => void>();
      const events = new Map<string, number[]>();
      let ids = 0;
      let landed: ((dropped: boolean) => void) | null = null;
      const calls: Shell["calls"] = [];
      type Shell = { calls: Array<[string, unknown]>; emit(event: string, payload: unknown): void; land(dropped: boolean): void };
      const emit = (event: string, payload: unknown) => events.get(event)?.forEach((id) => heard.get(id)?.({ event, id, payload }));
      const send = (payload: unknown) => emit("foundation-send", payload);
      const device = (c: string, alias: string, deviceType: string, foundation: string | null) => ({ fingerprint: c.repeat(64), alias, deviceModel: null, deviceType, foundation, addr: `192.168.1.${c.charCodeAt(0)}:53317`, foundBy: "scan", encrypted: true, lastSeen: Date.now() });
      const look = async () => {
        const networks = ["192.168.1.0/24"];
        for (let asked = 0; asked < 253; asked += 23) {
          send({ kind: "looking", asked, of: 253, networks, done: false });
          if (asked === 92) send({ kind: "device", device: device("p", "Pixel 8", "mobile", null) });
          if (asked === 138) send({ kind: "device", device: device("w", "Workshop PC", "desktop", "0.3.257") });
          if (asked === 184) send({ kind: "device", device: device("k", "Kai's laptop", "desktop", "0.3.257") });
          await new Promise((r) => setTimeout(r, 110));
        }
        send({ kind: "looking", asked: 253, of: 253, networks, done: true });
      };
      const answers: Record<string, (args: Record<string, unknown>) => unknown> = {
        capture_shell: () => ({ native: false, drag: true, glass, room: true, hotkey: false, control: control ? ["practice", "claude"] : [], screenshots: "/Users/ada/Pictures/Screenshots", vault: true, carried: false }),
        "plugin:event|listen": ({ event, handler }) => (events.set(event as string, [...(events.get(event as string) ?? []), handler as number]), ++ids),
        "plugin:event|unlisten": () => undefined,
        "plugin:send|state": () => ({ identity: { fingerprint: "s".repeat(64), alias: "Ada's Mac", deviceModel: "Mac", deviceType: "desktop", port: 53317 }, receiving: true, devices: [], transfers: [], addresses: ["192.168.1.20"], saveDir: "/Users/ada/Downloads/Foundation" }),
        "plugin:send|tailnet": () => [],
        "plugin:send|look_around": () => void look(),
        "plugin:send|add": ({ address }) => ({ ...device("t", String(address), "desktop", "0.3.257"), foundBy: "typed" }),
        "plugin:send|receive": ({ on }) => on,
        clip_save: () => "/Users/ada/Pictures/Screenshots/x.png",
        clip_drag: () => new Promise<boolean>((r) => (landed = r)),
        clip_forget: () => undefined,
        capture_strip: () => undefined,
        clipboard_window: () => undefined,
        clipboard_room: () => undefined,
        clipboard_quit: ({ sure }) => (sure ? null : ((window as unknown as { question?: string }).question ?? null)),
        control_runs: () => ((window as unknown as { runs?: unknown[] }).runs ??= [{ id: "1", at: 1_767_100_000_000, task: "Find last week's invoices", who: "practice", hands: "plan", state: "failed", why: "It kept trying the same thing, so it stopped.", steps: [{ t: 0.4, kind: "look", text: "Inbox" }], asks: null }]),
        control_start: ({ ask }) => ({ id: "2", at: 1_767_200_000_000, ...(ask as object), state: "running", why: null, steps: [], asks: null }),
        control_answer: () => true,
        control_stop: () => undefined,
        control_clear: () => void ((window as unknown as { runs?: unknown[] }).runs = []),
        control_watch: () => undefined,
        control_note: ({ height }) => (height as number) > 0,
      };
      const w = window as unknown as { shell: Shell; __TAURI_INTERNALS__: unknown; __TAURI_EVENT_PLUGIN_INTERNALS__: unknown };
      w.shell = { calls, emit, land: (dropped) => landed?.(dropped) };
      w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
      w.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "clipboard" }, currentWebview: { label: "clipboard", windowLabel: "clipboard" } },
        transformCallback: (fn: (e: unknown) => void) => (heard.set(++ids, fn), ids),
        unregisterCallback: () => {},
        invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
          if (!answers[cmd]) throw new Error(`no ${cmd} in this stand-in`);
          if (cmd !== "plugin:event|listen") calls.push([cmd, args instanceof Uint8Array ? args.length : args]);
          return answers[cmd](args);
        },
      };
    },
    [night, glass, control] as const,
  );
}

/**
 * what the system's glass draws behind the page. `light` is the lightest any of macOS's dark materials drew on this
 * machine (its HUD's, 145 of 255; the one the window uses drew 87 over the same backdrop): the hardest for white words
 */
const desktop = (page: Page, look: "light" | "picture") =>
  page.addStyleTag({ content: `html.is-glass { background: ${look === "light" ? "rgb(145 146 145)" : "linear-gradient(150deg, #1e3a4c, #7d6450 45%, #4c3240 70%, #1d242e)"} !important; }` });

/** every word on the board against what is drawn right behind it, by WCAG's measure; the ones under `least` */
async function faint(page: Page, least: number) {
  const words = await page.evaluate(() => {
    const out: Array<{ text: string; x: number; y: number; colour: string }> = [];
    const seen = document.createTreeWalker(document.querySelector("[data-clipboard]")!, NodeFilter.SHOW_TEXT);
    for (let n = seen.nextNode(); n; n = seen.nextNode()) {
      const el = n.parentElement!;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      const css = getComputedStyle(el);
      if (!n.textContent!.trim() || r.width < 3 || r.bottom > innerHeight || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest("[disabled], .clip-face, [inert]")) continue;
      // just before the first letter, where its ground is and it isn't
      out.push({ text: n.textContent!.trim().slice(0, 40), x: r.left - 1.5, y: r.top + r.height / 2, colour: css.color });
    }
    return out;
  });
  const shot = (await page.screenshot()).toString("base64");
  const measured = await page.evaluate(
    async ([shot, words]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${shot}`;
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      const g = c.getContext("2d", { willReadFrequently: true })!;
      const px = (x: number, y: number) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3);
      const lum = (v: number[]) => v.map((n) => n / 255).map((n) => (n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)).reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
      return words.map((w) => {
        g.drawImage(img, 0, 0);
        const ground = px(w.x, w.y);
        // the word's own colour, with what is see-through in it, laid on that ground
        g.fillStyle = `rgb(${ground.join(" ")})`;
        g.fillRect(0, 0, 4, 4);
        g.fillStyle = w.colour;
        g.fillRect(0, 0, 4, 4);
        const [hi, lo] = [lum(ground), lum(px(1, 1))].sort((a, b) => b - a);
        return { text: w.text, ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 };
      });
    },
    [shot, words] as const,
  );
  expect(measured.length).toBeGreaterThan(5);
  return { least: Math.min(...measured.map((m) => m.ratio)), under: measured.filter((m) => m.ratio < least) };
}

/** pictures drawn here, let go on the board the way another app lets go of files */
async function bring(page: Page, how: "drop" | "paste", names: string[]) {
  await page.evaluate(
    async ([how, names]) => {
      const data = new DataTransfer();
      for (const [i, name] of names.entries()) {
        const c = Object.assign(document.createElement("canvas"), { width: 640, height: 400 + i * 90 });
        const g = c.getContext("2d")!;
        g.fillStyle = ["#d8e2dc", "#24405c", "#8d5b4c", "#e9c46a"][i % 4];
        g.fillRect(0, 0, 640, c.height);
        g.fillStyle = "#fff";
        for (let r = 0; r < 5; r++) g.fillRect(40, 50 + r * 60, 180 + ((r * 97 + i * 53) % 340), 26);
        data.items.add(new File([await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/png"))], name, { type: "image/png" }));
      }
      const board = document.querySelector("[data-clipboard]")!;
      if (how === "paste") return void board.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      board.dispatchEvent(new DragEvent("dragover", { dataTransfer: data, bubbles: true, cancelable: true }));
      board.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
    },
    [how, names] as const,
  );
}

async function open(page: Page, width: number, options?: Parameters<typeof standIn>[1]) {
  await standIn(page, options);
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/clipboard.html");
  const board = page.locator("[data-clipboard]");
  await expect(board.getByRole("button", { name: "Send to a device" })).toBeVisible();
  return board;
}

const tabNames = (board: Locator) => board.getByRole("tab").evaluateAll((tabs) => tabs.map((t) => [t.getAttribute("aria-label")!.replace(/ \d+$/, ""), (t.querySelector(".cb-tab-name") as HTMLElement).offsetWidth > 4] as const));

for (const night of [true, false]) {
  const name = night ? "night" : "day";
  test(`over the lightest glass every word still reads, ${name}`, async ({ page }) => {
    const board = await open(page, 440, { night });
    await desktop(page, "light");
    await bring(page, "drop", ["Frame A.png", "Frame B.png"]);
    await expect(board.locator("[data-clip]")).toHaveCount(2);
    await page.mouse.move(2, 890);
    const seen: Record<string, number> = {};
    for (const what of ["at rest", "Recording options", "Send to a device"]) {
      if (what !== "at rest") await board.getByRole("button", { name: what }).first().click();
      if (what === "Send to a device") await expect(board.getByText("3 devices here now")).toBeVisible();
      await page.mouse.move(2, 890);
      await settle(page);
      const { least, under } = await faint(page, 4.5);
      expect(under, what).toEqual([]);
      seen[what] = least;
    }
    console.log(`least contrast, ${name}:`, JSON.stringify(seen));
    await page.screenshot({ path: `${SHOTS}/07_lightest-glass-${name}.png` });
  });

  test(`one row at rest, and what unfolds from it, ${name}`, async ({ page }) => {
    const board = await open(page, 440, { night });
    await desktop(page, "picture");
    await bring(page, "drop", ["Frame A.png", "Frame B.png", "Frame C.png", "Frame D.png"]);
    await expect(board.locator("[data-clip]")).toHaveCount(4);
    await settle(page);
    const shot = (n: string) => page.screenshot({ path: `${SHOTS}/${n}-${name}.png` });
    await shot("01_at-rest");
    expect((await board.locator(".cb-top").boundingBox())!.height).toBeLessThan(48);
    // its three starts are there to press before anything is unfolded
    for (const start of ["capture-new", "record", "record-area", "meeting"]) await expect(board.locator(`[data-${start}]`)).toBeVisible();

    await board.getByRole("button", { name: "Recording options" }).click();
    await expect(board.getByRole("button", { name: "Your microphone" })).toBeVisible();
    await board.getByRole("button", { name: "The computer's sound" }).click();
    await settle(page);
    await shot("02_options");
    for (const start of ["capture-new", "record", "record-area", "meeting"]) await expect(board.locator(`[data-${start}]`)).toHaveCount(1);
    const keep = board.getByRole("checkbox", { name: "Keep a meeting's sound" });
    await expect(keep).toBeChecked();
    await keep.click();
    await expect(keep).not.toBeChecked();

    // one at a time: Send takes its place
    await board.getByRole("button", { name: "Send to a device" }).click();
    await expect(board.getByText(/^Searching 192\.168\.1\.x: \d+ of 253$/)).toBeVisible();
    await expect(board.getByRole("button", { name: "Your microphone" })).toHaveCount(0);
    await expect(board.locator('[data-device^="pp"]')).toBeVisible();
    await shot("03_searching");
    await expect(board.getByText("3 devices here now")).toBeVisible();
    await settle(page);
    await shot("04_found");
    await board.getByRole("button", { name: "Send to a device" }).first().click();
    await expect(board.locator(".cb-send")).toHaveCount(0);
  });
}

for (const night of [true, false]) {
  const name = night ? "night" : "day";
  test(`the options unfold in one movement, and the bar holds still, ${name}`, async ({ page }) => {
    const board = await open(page, 440, { night });
    await desktop(page, "picture");
    await bring(page, "drop", ["Frame A.png", "Frame B.png"]);
    await settle(page);
    const press = board.getByRole("button", { name: "Recording options" });
    for (const way of ["unfold", "fold"]) {
      // the whole of it, a step at a time by its own clock, so a busy computer sees the same: where the bar's buttons
      // stand, how tall the whole is, and what shows through what
      const frames = await press.evaluate(async (button: HTMLElement) => {
        button.click();
        await new Promise((r) => setTimeout(r, 0));
        const moves = document.getAnimations().filter((a) => a instanceof CSSTransition);
        moves.forEach((a) => a.pause());
        const seen = (what: string) => Number(getComputedStyle(document.querySelector(what)!).opacity);
        const out: Array<{ buttons: string; bar: number; height: number; through: number; clipped: boolean }> = [];
        for (let at = 0; at <= 400; at += 16) {
          moves.forEach((a) => (a.currentTime = at));
          const bar = document.querySelector(".cb-bar")!;
          out.push({
            buttons: [...bar.querySelectorAll(".cb-round")].map((b) => Math.round(b.getBoundingClientRect().left)).join(),
            bar: Math.round(bar.getBoundingClientRect().height),
            height: document.querySelector(".cb-deck")!.getBoundingClientRect().height,
            through: Math.min(seen(".cb-bar .cb-starts"), seen(".cb-bar-name")),
            clipped: getComputedStyle(document.querySelector("#cb-options")!).clipPath !== "none",
          });
        }
        moves.forEach((a) => a.finish());
        return out;
      });
      expect(new Set(frames.map((f) => `${f.buttons} ${f.bar}`)).size, way).toBe(1);
      const steps = frames.slice(1).map((f, i) => f.height - frames[i].height);
      expect(steps.every((d) => (way === "unfold" ? d >= -0.5 : d <= 0.5)), `${way} goes one way: ${steps.map((d) => d.toFixed(1))}`).toBe(true);
      expect(Math.abs(frames.at(-1)!.height - frames[0].height)).toBeGreaterThan(80);
      // the marks and the name are never read through each other, and nothing unfolding is seen under the bar's foot
      expect(Math.max(...frames.map((f) => f.through)), way).toBeLessThan(0.1);
      const moving = frames.filter((f) => Math.abs(f.height - frames[0].height) > 1 && Math.abs(f.height - frames.at(-1)!.height) > 1);
      expect(moving.length, `${way}: frames seen on the way`).toBeGreaterThan(3);
      expect(moving.every((f) => f.clipped), way).toBe(true);
      await page.mouse.move(2, 890);
      await settle(page);
      await page.screenshot({ path: `${BAR}/${way === "unfold" ? "02_unfolded" : "01_at-rest"}-${name}.png`, clip: { x: 0, y: 0, width: 440, height: 420 } });
    }
  });

  test(`the arrow puts it away, the cross quits and asks first where more would go, ${name}`, async ({ page }) => {
    const board = await open(page, 440, { night });
    await desktop(page, "picture");
    await board.getByRole("button", { name: "Put the clipboard away" }).click();
    await expect.poll(() => calls(page, "clipboard_window")).toEqual([{ show: false, tab: null, dock: false }]);
    expect(await calls(page, "clipboard_quit")).toEqual([]);
    // nothing else of Foundation's is open: one press
    await board.getByRole("button", { name: "Quit Foundation" }).click();
    await expect.poll(() => calls(page, "clipboard_quit")).toEqual([{ sure: false }]);
    // its window is open too: it is asked, and the second press is the answer
    await page.evaluate(() => void ((window as unknown as { question: string }).question = "Quit, and stop its server?"));
    await board.getByRole("button", { name: "Quit Foundation" }).click();
    const ask = board.getByRole("button", { name: "Quit, and stop its server?" });
    await expect(ask).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${BAR}/03_asked-${name}.png`, clip: { x: 0, y: 0, width: 440, height: 120 } });
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await board.evaluate((el) => [...el.querySelectorAll(".cw-head *")].filter((x) => x.getBoundingClientRect().right > innerWidth).length)).toBe(0);
    // left alone, the question goes, and nothing has ended
    await expect(ask).toHaveCount(0);
    expect((await calls(page, "clipboard_quit")).at(-1)).toEqual({ sure: false });
    await board.getByRole("button", { name: "Quit Foundation" }).click();
    await ask.click();
    await expect.poll(async () => (await calls(page, "clipboard_quit")).at(-1)).toEqual({ sure: true });
  });
}

test("every tab is in reach at every width, and the picked one keeps its name", async ({ page, browserName }) => {
  const board = await open(page, 440);
  await desktop(page, "picture");
  // Playwright's WebKit keeps no pictures between two pages of a test (the Mac app's does): there the tabs have no counts
  if (browserName !== "webkit") {
    await bring(page, "drop", ["Frame A.png", "Frame B.png"]);
    await expect(board.locator("[data-clip]")).toHaveCount(2);
  }
  for (const width of [320, 360, 440, 560, 760]) {
    await page.setViewportSize({ width, height: 900 });
    for (const pick of ["Captures", "Meetings", "Vault"]) {
      await board.getByRole("tab", { name: new RegExp(`^${pick}`) }).click();
      await settle(page, 450);
      const right = (await board.locator(".cb-tabs").boundingBox())!;
      const last = (await board.getByRole("tab").last().boundingBox())!;
      expect(last.x + last.width, `${pick} at ${width}`).toBeLessThanOrEqual(right.x + right.width + 0.5);
      const names = await tabNames(board);
      expect(names.map(([n]) => n)).toEqual(["Captures", "Recordings", "Meetings", "Received", "Vault"]);
      const named = names.filter(([, shown]) => shown).map(([n]) => n);
      // all of them, or the picked one alone
      expect(named, `at ${width}`).toEqual(width >= 560 ? names.map(([n]) => n) : [pick]);
    }
    await board.getByRole("tab", { name: /^Captures/ }).click();
    await settle(page, 450);
    await page.screenshot({ path: `${SHOTS}/05_width-${width}.png`, clip: { x: 0, y: 0, width, height: 420 } });
    // nothing on the bar or the tabs runs past the window either
    const past = await board.evaluate((el) => [...el.querySelectorAll<HTMLElement>(".cw-head *, .cb-top *, .cb-tabs *")].filter((x) => !x.closest("svg, .cb-tab-name") && x.getBoundingClientRect().right > innerWidth + 0.5).map((x) => x.className));
    expect(past, `at ${width}`).toEqual([]);
  }
});

test("Send finds a device by its name, and asks an address that is typed", async ({ page }) => {
  const board = await open(page, 440);
  await board.getByRole("button", { name: "Send to a device" }).click();
  await expect(board.getByText("3 devices here now")).toBeVisible();
  // Foundation first, then other apps
  await expect(board.locator(".send-eyebrow")).toHaveText(["Foundation, nearby", "Other apps, nearby"]);
  const field = board.getByRole("textbox", { name: /Find a device/ });
  await field.fill("work");
  await expect(board.locator("[data-device]")).toHaveCount(1);
  await expect(board.locator("[data-device]")).toContainText("Workshop PC");
  await field.fill("192.168.1.77");
  await expect(board.getByText("Add asks “192.168.1.77” itself.")).toBeVisible();
  await field.press("Enter");
  await expect(board.locator("[data-device]")).toHaveCount(4);
  expect((await shellOf(page)).filter(([c]) => c === "plugin:send|add")).toEqual([["plugin:send|add", { address: "192.168.1.77" }]]);
  // opening it again so soon doesn't search again; pressing Search does
  const looks = async () => (await shellOf(page)).filter(([c]) => c === "plugin:send|look_around").length;
  await board.getByRole("button", { name: "Send to a device" }).first().click();
  await board.getByRole("button", { name: "Send to a device" }).first().click();
  await settle(page, 400);
  expect(await looks()).toBe(1);
  await board.getByRole("button", { name: "Search" }).click();
  await expect.poll(looks).toBe(2);
});

test("a picture comes in by a drop or a paste, and goes out by the system's drag", async ({ page }) => {
  const board = await open(page, 440);
  await desktop(page, "picture");
  await bring(page, "drop", ["Frame A.png"]);
  await bring(page, "paste", ["Frame B.png"]);
  const clips = board.locator("[data-clip]");
  await expect(clips).toHaveCount(2);
  const drags = async () => (await shellOf(page)).filter(([c]) => c === "clip_drag");

  // held over the board, it says where to let go; gone again, it says nothing
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "x.png", { type: "image/png" }));
    document.querySelector("[data-clipboard]")!.dispatchEvent(new DragEvent("dragover", { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await expect(board.locator(".cb-well")).toBeVisible();
  await expect(board.locator(".cb-well")).toHaveCount(0);

  // pulled a little it leaves, once, and its place waits for it
  const at = (await clips.first().locator(".clip-face").boundingBox())!;
  await page.mouse.move(at.x + 60, at.y + 50);
  await page.mouse.down();
  await page.mouse.move(at.x + 90, at.y + 80, { steps: 4 });
  await expect(clips.first()).toHaveClass(/is-out/);
  expect(await drags()).toHaveLength(1);
  // with nothing written on it, the picture goes alone
  const { name, notes } = (await drags())[0][1] as { name: string; notes: boolean };
  expect(notes).toBe(false);
  await page.mouse.up();
  // let go on the board it came from: it is here already
  await bring(page, "drop", [name]);
  await page.evaluate(() => (window as unknown as { shell: Shell }).shell.land(true));
  await expect(clips.first().getByRole("status", { name: "Dropped" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/06_landed.png`, clip: { x: 0, y: 0, width: 440, height: 480 } });
  await expect(clips.first().getByRole("status")).toHaveCount(0);
  await bring(page, "drop", [name]);
  await settle(page, 400);
  await expect(clips).toHaveCount(2);
  // the pull was not a press: nothing opened
  await expect(board.locator(".clip-editor")).toHaveCount(0);
  // and a press still is one
  await clips.first().locator(".clip-face").click();
  await expect(board.locator(".clip-editor")).toBeVisible();
});

/** a drawn desktop in place of the browser's picker; when it was asked for is written down among the shell's calls */
const drawnScreen = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem("foundation.record", JSON.stringify({ mic: false, sound: false, words: false, countdown: 0 }));
    navigator.mediaDevices.getDisplayMedia = async () => {
      (window as unknown as { shell: { calls: unknown[] } }).shell.calls.push(["picker", null]);
      const c = Object.assign(document.createElement("canvas"), { width: 1920, height: 1080 });
      const g = c.getContext("2d")!;
      let n = 0;
      const paint = () => {
        g.fillStyle = "#24405c";
        g.fillRect(0, 0, 1920, 1080);
        g.fillStyle = "#f4efe6";
        g.fillRect(180, 120, 1000, 720);
        g.fillStyle = "#24405c";
        g.font = "600 44px sans-serif";
        g.fillText("A made-up desktop", 240, 220);
        for (let r = 0; r < 7; r++) g.fillRect(240, 290 + r * 70, 420 + ((r * 137) % 380), 22);
        g.fillStyle = "#e9c46a";
        g.fillRect(1280, 200 + (n++ % 40) * 4, 460, 300);
      };
      paint();
      setInterval(paint, 50);
      return c.captureStream(24);
    };
  });

for (const night of [true, false]) {
  const name = night ? "night" : "day";
  test(`a part of the screen is recorded from the tray's window, which has the room for it and gives it back, ${name}`, async ({ page }) => {
    await drawnScreen(page);
    const board = await open(page, 440, { night });
    await desktop(page, "picture");
    await settle(page);
    await page.screenshot({ path: `${ROOM}/01_bar-${name}.png`, clip: { x: 0, y: 0, width: 440, height: 300 } });
    const asked = async () => (await shellOf(page)).filter(([c]) => c === "clipboard_room" || c === "picker").map(([c, a]) => (c === "picker" ? c : [(a as { need: string }).need, (a as { unseen: boolean }).unseen]));
    // nothing left grown from a page before this one
    await expect.poll(async () => (await asked()).at(-1)).toEqual([null, false]);
    const start = await asked();
    const stage = page.locator(".cap-over [data-capture-stage]");

    // called off by Esc: the window stays, at its own size
    await board.locator("[data-record-area]").click();
    await expect(stage.locator(".cap-screen")).toBeVisible();
    expect(await asked()).toEqual([...start, ["picker", true], "picker", ["area", true]]);
    await page.keyboard.press("Escape");
    await expect(stage).toHaveCount(0);
    await expect(board.locator("[data-record-area]")).toBeEnabled();
    expect((await asked()).at(-1)).toEqual([null, false]);
    expect((await shellOf(page)).filter(([c]) => c === "clipboard_window")).toEqual([]);

    // pulled, in a window as large as the shell makes it
    const before = (await asked()).length;
    await board.locator("[data-record-area]").click();
    await expect(stage.locator(".cap-screen")).toBeVisible();
    await page.setViewportSize({ width: 1600, height: 900 });
    await settle(page);
    const b = (await stage.boundingBox())!;
    expect(b.width / b.height).toBeCloseTo(16 / 9, 2);
    await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.75, b.y + b.height * 0.75, { steps: 5 });
    await page.screenshot({ path: `${ROOM}/02_pulling-${name}.png` });
    await page.mouse.up();
    await page.setViewportSize({ width: 440, height: 900 });
    await expect(board.locator("[data-live]")).toHaveAttribute("data-live", "recording");
    // its size is given back, and it stays out of the picture while a part of the screen is recorded
    expect((await asked()).slice(before)).toEqual([["picker", true], "picker", ["area", true], [null, true]]);
    await settle(page, 1200);
    await page.screenshot({ path: `${ROOM}/03_recording-${name}.png` });
    await board.getByRole("button", { name: "Stop and keep" }).click();
    const video = board.locator("video");
    await expect(video).toBeVisible({ timeout: 15_000 });
    const w = await video.evaluate(async (v: HTMLVideoElement) => (await new Promise((r) => (v.readyState ? r(0) : (v.onloadedmetadata = r))), v.videoWidth));
    expect(Math.abs(w - 960)).toBeLessThan(8);
    await expect.poll(async () => (await asked()).at(-1)).toEqual([null, false]);
  });
}

test("a whole screen gets the picker's room only while it is asked, and a picker closed gives it back", async ({ page }) => {
  await drawnScreen(page);
  const board = await open(page, 440);
  const needs = async () => (await shellOf(page)).filter(([c]) => c === "clipboard_room").map(([, a]) => (a as { need: string | null }).need);
  await settle(page);
  const atRest = (await needs()).length;
  await board.locator("[data-record]").click();
  await expect(board.locator("[data-live]")).toHaveAttribute("data-live", "recording");
  expect((await needs()).slice(atRest)).toEqual(["picker", null]);
  await board.getByRole("button", { name: "Throw it away" }).click();
  await board.getByRole("button", { name: "Throw it away?" }).click();
  await expect(board.locator("[data-record]")).toBeEnabled();
  await page.evaluate(() => (navigator.mediaDevices.getDisplayMedia = async () => { throw new DOMException("no", "NotAllowedError"); }));
  const before = (await needs()).length;
  await board.locator("[data-record]").click();
  await expect.poll(async () => (await needs()).slice(before)).toEqual(["picker", null, null]);
  await expect(board.locator("[data-record]")).toBeEnabled();
});

test("with no glass behind it the window keeps its own ground, and a double press on its bar docks it", async ({ page }) => {
  const board = await open(page, 440, { glass: false });
  await expect(page.locator("html")).not.toHaveClass(/is-glass/);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await board.locator(".cw-head b").dblclick();
  await expect.poll(async () => (await shellOf(page)).filter(([c]) => c === "clipboard_window")).toEqual([["clipboard_window", { show: true, tab: null, dock: true }]]);
});

for (const night of [true, false]) {
  const name = night ? "night" : "day";
  test(`the design page shows its parts, ${name}`, async ({ page }) => {
    await page.addInitScript((n) => localStorage.setItem("foundation-night", n), night ? "1" : "0");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/?rafshim#/design/cards");
    const parts = page.locator("[data-capture-demo-parts]");
    await parts.scrollIntoViewIfNeeded();
    // folded where they don't fit, and every one of them inside its row
    const rows = await parts.locator(".cb-tabs").evaluateAll((all) => all.map((row) => ({ folded: row.hasAttribute("data-folded"), past: [...row.children].some((t) => t.getBoundingClientRect().right > row.getBoundingClientRect().right + 0.5) })));
    expect(rows).toEqual([{ folded: false, past: false }, { folded: true, past: false }, { folded: true, past: false }]);
    await settle(page);
    await parts.screenshot({ path: `${SHOTS}/08_parts-${name}.png` });
    const send = page.locator('[data-send-demo="room"]');
    await send.scrollIntoViewIfNeeded();
    await expect(send.getByText("Searching 192.168.1.x: 132 of 253")).toHaveCount(2);
    await expect(send.getByText(/^Nothing answered\./)).toBeVisible();
    await settle(page);
    await send.screenshot({ path: `${SHOTS}/09_send-${name}.png` });
  });
}

const AT_WORK = {
  id: "2",
  at: 1_767_200_000_000,
  task: "Reply to the caterer that we are twelve",
  who: "claude",
  hands: "each",
  state: "running",
  why: null as string | null,
  steps: [
    { t: 0.5, kind: "look", text: "Inbox" },
    { t: 1.9, kind: "think", text: "The message is open, so I can answer it here." },
    { t: 2, kind: "act", text: "Press “Reply”" },
    { t: 2.5, kind: "refused", text: "Press “Attach”. You said no." },
    { t: 3.8, kind: "say", text: "The reply is written." },
  ],
  asks: null as object | null,
};
const SEND = { n: 3, what: "Press “Send”", why: "This sends your message." };
const tell = (page: Page, run: object) => page.evaluate((r) => (window as unknown as { shell: Shell }).shell.emit("control", r), run);
const calls = async (page: Page, cmd: string) => (await shellOf(page)).filter(([c]) => c === cmd).map(([, a]) => a);

for (const night of [true, false]) {
  const name = night ? "night" : "day";
  test(`Control is asked, followed, put away and stopped, ${name}`, async ({ page }) => {
    const board = await open(page, 440, { night, control: true });
    await desktop(page, "light");
    const way = board.getByRole("button", { name: "Control", exact: true });
    await way.click();
    const pane = board.getByRole("region", { name: "Control" });
    // practice has no hands to choose for; with Claude it only plans until a person says otherwise
    await expect(pane.getByRole("radiogroup", { name: "What it may do" })).toHaveCount(0);
    await pane.getByRole("radio", { name: "Claude" }).check();
    await expect(pane.getByRole("radio", { name: "Only plan" })).toBeChecked();
    await expect(pane.getByText(/window in front go to Anthropic/)).toBeVisible();
    await expect(pane.getByRole("button", { name: "Share the window and plan" })).toBeDisabled();
    await pane.getByRole("radio", { name: "Ask me each step" }).check();
    await settle(page);
    await page.screenshot({ path: `${CONTROL}/01_ask-${name}.png` });
    expect((await faint(page, 4.5)).under, "asking").toEqual([]);

    await pane.getByRole("textbox").fill(AT_WORK.task);
    await pane.getByRole("button", { name: "Share the window and start" }).click();
    await expect.poll(() => calls(page, "control_start")).toEqual([{ ask: { task: AT_WORK.task, who: "claude", hands: "each", share: true } }]);
    await expect(pane.getByRole("textbox")).toHaveCount(0);
    await tell(page, AT_WORK);
    await expect(pane.getByRole("log").getByText("Press “Reply”")).toBeVisible();
    await expect(pane.getByText("Held back: Press “Attach”. You said no.")).toBeVisible();
    // a step it may not take alone waits for a yes, and the yes names the question it answers
    await tell(page, { ...AT_WORK, asks: SEND });
    await expect(pane.getByText("Asking you")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${CONTROL}/02_at-work-${name}.png` });
    expect((await faint(page, 4.5)).under, "at work").toEqual([]);

    await pane.getByRole("button", { name: "Allow this" }).click();
    await expect.poll(() => calls(page, "control_answer")).toEqual([{ id: "2", n: 3, yes: true }]);
    await tell(page, AT_WORK);
    await expect(pane.getByRole("group", { name: "Control is asking you" })).toHaveCount(0);

    // put away it goes on, the bar says so, and the shell is told its words are no longer read here
    await pane.getByRole("button", { name: "Put Control away" }).click();
    await expect(pane).toHaveCount(0);
    await expect(way).toHaveClass(/is-working/);
    expect(await calls(page, "control_stop")).toEqual([]);
    await expect.poll(async () => (await calls(page, "control_watch")).at(-1)).toEqual({ on: false });

    // its note opens the clipboard on it
    await page.evaluate(() => (window as unknown as { shell: Shell }).shell.emit("clipboard-tab", "control"));
    await expect(pane).toBeVisible();
    await pane.getByRole("button", { name: "Stop" }).click();
    await expect.poll(() => calls(page, "control_stop")).toHaveLength(1);
    await tell(page, { ...AT_WORK, state: "stopped" });
    await expect(pane.getByText("Stopped", { exact: true })).toBeVisible();

    // what it did before, and a history that goes only on a second press
    await pane.getByRole("button", { name: /Find last week's invoices/ }).click();
    await expect(pane.getByText("It kept trying the same thing, so it stopped.")).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${CONTROL}/03_history-${name}.png` });
    await pane.getByRole("button", { name: "Clear the history" }).click();
    expect(await calls(page, "control_clear")).toEqual([]);
    await pane.getByRole("button", { name: "Clear it all?" }).click();
    await expect(pane.getByText("Earlier")).toHaveCount(0);
  });

  test(`what Control says comes up, and goes by itself or by a press, ${name}`, async ({ page }) => {
    await standIn(page, { night, control: true });
    await page.setViewportSize({ width: 380, height: 260 });
    await page.clock.install();
    await page.goto("/control.html");
    const up = page.getByRole("status");
    const high = async () => ((await calls(page, "control_note")).at(-1) as { height: number } | undefined)?.height ?? -1;
    await expect.poll(high).toBe(0);
    // thinking and pressing are not talking
    await tell(page, { ...AT_WORK, steps: AT_WORK.steps.slice(0, 4) });
    await expect(up).toHaveCount(0);
    await tell(page, AT_WORK);
    await expect(up).toContainText("The reply is written.");
    await expect.poll(high).toBeGreaterThan(80);
    await page.clock.runFor(1000);
    await page.screenshot({ path: `${CONTROL}/04_says-${name}.png`, animations: "disabled" });
    // under the pointer it waits, and then it goes
    await up.hover();
    await page.clock.runFor(30_000);
    await expect(up).toBeVisible();
    await page.mouse.move(379, 259);
    await page.mouse.move(379, 400);
    await page.evaluate(() => document.querySelector(".ct-up-room")!.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: null })));
    await page.clock.runFor(30_000);
    await expect(up).toHaveCount(0);
    await expect.poll(high).toBe(0);
    // a question stays until it is answered, and goes when it is
    await tell(page, { ...AT_WORK, asks: SEND });
    await expect(up).toContainText("Press “Send”?");
    await page.clock.runFor(60_000);
    await expect(up).toBeVisible();
    await page.screenshot({ path: `${CONTROL}/06_asks-${name}.png`, animations: "disabled" });
    await up.getByRole("button", { name: "No", exact: true }).click();
    await expect.poll(async () => (await calls(page, "control_answer")).at(-1)).toEqual({ id: "2", n: 3, yes: false });
    // the same words don't come back; how it failed is new
    await tell(page, AT_WORK);
    await expect(up).toHaveCount(0);
    await tell(page, { ...AT_WORK, state: "failed", why: "The model didn't answer." });
    await expect(up).toContainText("The model didn't answer.");
    await expect(up.getByRole("button", { name: "Stop" })).toHaveCount(0);
    await up.getByRole("button", { name: "Show steps" }).click();
    await expect.poll(async () => (await calls(page, "clipboard_window")).at(-1)).toMatchObject({ show: true, tab: "control" });
    await expect(up).toHaveCount(0);
  });
}

for (const night of [true, false])
  test(`Control on the design page, ${night ? "night" : "day"}`, async ({ page }) => {
    await page.addInitScript((n) => localStorage.setItem("foundation-night", n ? "1" : "0"), night);
    await page.setViewportSize({ width: 1280, height: 1200 });
    await page.goto("/?rafshim#/design/cards");
    const demo = page.locator("[data-capture-demo-control]");
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.getByRole("log").first()).toBeVisible();
    await settle(page);
    await demo.screenshot({ path: `${CONTROL}/05_design-${night ? "night" : "day"}.png`, animations: "disabled" });
  });

test("a computer Control can't work is offered none", async ({ page }) => {
  const board = await open(page, 440);
  await expect(board.getByRole("button", { name: "Control", exact: true })).toHaveCount(0);
});
