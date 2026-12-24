/**
 * The capture clipboard's arithmetic (src/capture/clip.ts): names, picks, what travels with a clip,
 * and a stored clip read back as untrusted.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIP_MAX, clipFileName, clipId, clipLine, clipTitle, gridMarkdown, heldClips, sharedName, notesMarkdown, parseClip, rectOf, sourceOf, windowAt, windowOf, type Clip, type FrameInfo } from "../src/capture/clip";
import { engineFor, type Choices } from "../src/capture/choices";
import { phraseQueue } from "../src/capture/phrases";

const at = new Date(2026, 11, 17, 14, 30, 22).getTime();
const info: FrameInfo = {
  id: 1,
  kind: "image",
  width: 2560,
  height: 1440,
  x: -2560,
  y: 0,
  scale: 1.5,
  windows: [
    { x: 100, y: 100, w: 800, h: 600, title: "Budget.xlsx", app: "EXCEL" },
    { x: 0, y: 0, w: 2560, h: 1400, title: "Foundation", app: "tauri-app" },
  ],
  front: { x: 0, y: 0, w: 2560, h: 1400, title: "Foundation", app: "tauri-app" },
};
const clip = (over: Partial<Clip> = {}): Clip => ({
  id: clipId(at, "k3x9"),
  kind: "image",
  at,
  width: 640,
  height: 480,
  name: clipFileName(at, "image"),
  source: sourceOf(info, "region", { x: 200, y: 200, w: 640, h: 480 }),
  note: "",
  marks: [],
  ...over,
});

test("a clip's id and file name are what the shell lets become a folder and a file", () => {
  assert.equal(clipId(at, "k3x9"), "20261217-143022-k3x9");
  assert.match(clipId(at, "../../x y"), /^[A-Za-z0-9-]{1,64}$/);
  assert.equal(clipFileName(at, "image"), "Foundation 2026-12-17 143022.png");
  assert.equal(clipFileName(at, "video"), "Foundation 2026-12-17 143022.webm");
  // two in one second don't overwrite each other
  assert.equal(clipFileName(at, "image", ["Foundation 2026-12-17 143022.png"]), "Foundation 2026-12-17 143022 (2).png");
  assert.equal(clipFileName(at, "image", ["Foundation 2026-12-17 143022.png", "Foundation 2026-12-17 143022 (2).png"]), "Foundation 2026-12-17 143022 (3).png");
});

test("a pull is a whole-pixel rectangle inside the screen, whichever way it was pulled", () => {
  assert.deepEqual(rectOf(10.4, 20.6, 110.2, 80.1, 2560, 1440), { x: 10, y: 21, w: 100, h: 59 });
  assert.deepEqual(rectOf(110, 80, 10, 20, 2560, 1440), { x: 10, y: 20, w: 100, h: 60 });
  assert.deepEqual(rectOf(-50, -50, 5000, 5000, 2560, 1440), { x: 0, y: 0, w: 2560, h: 1440 });
});

test("the window under a point is the front-most one; a pick is of the window that holds its centre", () => {
  assert.equal(windowAt(info.windows, 150, 150)?.title, "Budget.xlsx");
  assert.equal(windowAt(info.windows, 1500, 1000)?.title, "Foundation");
  assert.equal(windowAt(info.windows, 2000, 1420), null);
  assert.equal(windowOf(info, { x: 200, y: 200, w: 100, h: 100 })?.title, "Budget.xlsx");
  // on bare desktop it's the window that had the keyboard
  assert.equal(windowOf(info, { x: 2000, y: 1410, w: 20, h: 20 })?.title, "Foundation");
  assert.deepEqual(sourceOf(info, "region", { x: 200, y: 200, w: 640, h: 480 }), {
    mode: "region",
    title: "Budget.xlsx",
    app: "EXCEL",
    rect: { x: 200, y: 200, w: 640, h: 480 },
    screen: { x: -2560, y: 0, w: 2560, h: 1440 },
    scale: 1.5,
  });
});

test("the notes file says the person's words first, then what the capture is", () => {
  const md = notesMarkdown(clip({ note: "The total is wrong here.", marks: [{ tool: "text", ink: "red", points: [[5, 5]], text: "should be 42" }, { tool: "box", ink: "red", points: [[0, 0], [9, 9]] }], voice: { ms: 67_000, mime: "audio/webm" } }));
  assert.ok(md.startsWith("# Foundation 2026-12-17 143022.png\n\nThe total is wrong here.\n"));
  assert.ok(md.indexOf("The total is wrong here.") < md.indexOf("## About this capture"));
  for (const line of ['- "should be 42"', "- Window: Budget.xlsx", "- App: EXCEL", "- Taken: 2026-12-17 14:30:22", "- Picture: 640 × 480 px", "- Marked up: 2 marks", "- Voice note: voice.webm, 1:07"]) assert.ok(md.includes(line), line);
  assert.equal(clipLine(clip()), "Budget.xlsx · 640 × 480");
  assert.equal(clipLine(clip({ kind: "video", ms: 12_400 })), "Budget.xlsx · 0:12");
});

test("a stored clip is read as untrusted: whole, or not at all; a bad mark costs only itself", () => {
  const good = clip({ marks: [{ tool: "pen", ink: "blue", points: [[1, 2]] }] });
  assert.deepEqual(parseClip(JSON.parse(JSON.stringify(good))), good);
  for (const bad of [null, 3, {}, { ...good, id: "../x" }, { ...good, kind: "exe" }, { ...good, source: null }, { ...good, source: { ...good.source, rect: { x: "1" } } }]) assert.equal(parseClip(bad), null);
  const messy = parseClip({ ...good, note: 7, marks: [good.marks[0], { tool: "laser", ink: "blue", points: [] }, { tool: "pen", ink: "blue", points: [["a", 1]] }], extra: "x" });
  assert.equal(messy?.note, "");
  assert.equal(messy?.marks.length, 1);
  assert.ok(!("extra" in (messy as object)));
});

test("the clipboard holds the newest clips; the oldest fall off its end", () => {
  const many = Array.from({ length: CLIP_MAX + 3 }, (_, i) => clip({ id: `c${i}`, at: at + i }));
  const { kept, dropped } = heldClips(many);
  assert.equal(kept.length, CLIP_MAX);
  assert.equal(kept[0].id, `c${CLIP_MAX + 2}`);
  assert.deepEqual(dropped.map((c) => c.id), ["c2", "c1", "c0"]);
});

test("only camera placement travels with a video", () => {
  const movie = clip({ kind: "video", camera: "bottom-left" });
  const kept = parseClip(movie)!;
  assert.match(clipLine(kept), /\+ camera/);
  assert.match(notesMarkdown(kept), /Camera: Bottom left/);
  for (const camera of ["constructor", "private device ID", 1, null]) {
    assert.equal(parseClip({ ...movie, camera })?.camera, undefined);
  }
  assert.equal(parseClip({ ...movie, kind: "image" })?.camera, undefined);
});

const meeting = clip({
  kind: "audio",
  title: "Weekly",
  note: "Bearings are late.",
  ms: 3_725_000,
  width: 0,
  height: 0,
  moments: [
    { id: "b", at: 65_000, text: "Order\nthe seals", tag: "action" },
    { id: "a", at: 9_000, text: "Ship on Friday", tag: "decision" },
    { id: "c", at: 70_000, text: "Nice sketch", tag: "note" },
  ],
  lines: [{ at: 61_000, who: "others", text: "We could ship on Friday." }, { at: 2_000, who: "me", text: "Morning." }],
  missed: 1,
});

test("a meeting's note on a grid holds what was written, by its tag, then what was said, and says what was missed", () => {
  const md = gridMarkdown(meeting, true);
  const order = ["*Meeting · Thu 17 Dec, 14:30 · 1:02:05*", "Bearings are late.", "### Decisions\n- Ship on Friday (0:09)", "### Actions\n- [ ] Order the seals (1:05)", "### Moments\n- **1:10** Nice sketch", "### Transcript\n- **0:02 Me:** Morning.\n- **1:01 Others:** We could ship on Friday.", "*1 phrase could not be transcribed.*"].map((x) => md.indexOf(x));
  assert.ok(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), md);
  // left out by choice, not a word of it goes
  const without = gridMarkdown(meeting, false);
  assert.ok(!without.includes("Transcript") && !without.includes("Morning"));
  assert.equal(clipTitle(meeting), "Weekly");
  assert.equal(clipTitle({ ...meeting, title: "  " }), "Meeting, Thu 17 Dec, 14:30");
});

test("a stored meeting is read as untrusted: a bad moment, line or grid costs only itself", () => {
  const grid = { board: "b1", boardName: "Rim drive", section: "Weekly", note: "n1", transcript: true, name: "Weekly", pushed: "x", at };
  assert.deepEqual(parseClip(JSON.parse(JSON.stringify({ ...meeting, grid }))), { ...meeting, grid });
  const messy = parseClip({ ...meeting, moments: [meeting.moments![0], { id: 1, at: 2, text: "x" }, { id: "z", at: 5, text: "y", tag: "constructor" }], lines: [{ at: -1, who: "me", text: "x" }, { at: 1, who: "toString", text: "hm" }], grid: { board: "", note: "n" } })!;
  assert.deepEqual(messy.moments!.map((m) => m.tag), ["action", "note"]);
  assert.deepEqual(messy.lines, [{ at: 1, who: "all", text: "hm" }]);
  assert.ok(!("grid" in messy));
});

test("a shared screen is never called by the browser's number for it", () => {
  assert.deepEqual(["screen:-3:0", "web-contents-media-stream://1:2", "window:13:0", "Budget.xlsx"].map(sharedName), ["", "", "", "Budget.xlsx"]);
});

test("recordings and meetings never fall off the clipboard's end", () => {
  const old = [{ ...meeting, id: "m", at: 1 }, clip({ id: "v", kind: "video", at: 2 })];
  const { kept, dropped } = heldClips([...old, ...Array.from({ length: CLIP_MAX + 1 }, (_, i) => clip({ id: `p${i}`, at: at + i }))]);
  assert.deepEqual(dropped.map((c) => c.id), ["p0"]);
  assert.ok(kept.some((c) => c.id === "m") && kept.some((c) => c.id === "v"));
});

test("phrases are written down in order; a failing one is tried again, then counted, and stops nothing", async () => {
  const lines: string[] = [];
  let missed = 0;
  const tries: Record<number, number> = {};
  const queue = phraseQueue(
    async (pcm) => {
      const n = new Uint8Array(pcm)[0];
      tries[n] = (tries[n] ?? 0) + 1;
      if (n === 1 && tries[n] === 1) throw new Error("busy");
      if (n === 2) throw new Error("no");
      return n === 3 ? "" : `line ${n}`;
    },
    { onLine: (l) => lines.push(`${l.at} ${l.who} ${l.text}`), onMissed: () => missed++ },
    [1, 1],
  );
  for (const n of [1, 2, 3, 4]) queue.push(n * 100, n === 4 ? "others" : "me", new Uint8Array([n]).buffer);
  await queue.drained();
  assert.deepEqual(lines, ["100 me line 1", "400 others line 4"]);
  assert.equal(missed, 1);
  assert.deepEqual(tries, { 1: 2, 2: 3, 3: 1, 4: 1 });
  assert.equal(queue.waiting(), 0);
});

test("the browser's own recogniser writes nothing down until a person says yes to it", () => {
  const c: Choices = { mic: true, sound: true, area: false, words: true, countdown: 3, keepSound: true, browserWords: false };
  assert.equal(engineFor(c, ["browser"]), null);
  assert.equal(engineFor({ ...c, browserWords: true }, ["browser"]), "browser");
  assert.equal(engineFor({ ...c, browserWords: true }, ["server", "browser"]), "server");
  assert.equal(engineFor({ ...c, words: false }, ["companion"]), null);
});
