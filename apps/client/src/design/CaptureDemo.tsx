/**
 * `#/design` → Floor → The capture clipboard: the real stage and the real board, on a drawn
 * stand-in for a screen. Nothing here reads the screen: the "screen" is painted from the page's
 * own tokens, and a pick on it is kept like any capture, so the first board under it is the live one.
 */
import { useEffect, useState } from "react";
import type { FrameInfo, PickMode, Rect } from "../capture/clip";
import { Check, Tabs, Well, type TabOf } from "../capture/Bits";
import { ClipBoard, Landed } from "../capture/ClipBoard";
import { ClipboardHead } from "../capture/ClipboardHead";
import type { Run } from "../capture/controlRun";
import { ControlNote } from "../capture/ControlNote";
import { ControlPane } from "../capture/ControlPane";
import { CaptureGlyph, DownloadGlyph, MeetingGlyph, VideoGlyph } from "../capture/glyphs";
import { LiveControls, LiveNotes, LiveStrip } from "../capture/LiveTake";
import { RecorderHost } from "../capture/RecorderHost";
import type { LiveTake } from "../capture/session";
import { Stage } from "../capture/Stage";
import { keepPicture } from "../capture/take";
import "../capture/capture.css";

const W = 1280;
const H = 720;
const WINDOWS = [
  { x: 520, y: 150, w: 620, h: 420, title: "Budget 2027", app: "Sheets" },
  { x: 90, y: 70, w: 700, h: 500, title: "Foundation", app: "Foundation" },
];
const INFO: FrameInfo = { id: 1, kind: "image", width: W, height: H, x: 0, y: 0, scale: 1, windows: WINDOWS, front: WINDOWS[0] };

/** a stand-in desktop, painted from the tokens: two windows and a taskbar */
function paintScreen(): HTMLCanvasElement {
  const css = getComputedStyle(document.documentElement);
  const t = (name: string) => css.getPropertyValue(name).trim();
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = t("--color-panel");
  g.fillRect(0, 0, W, H);
  for (const [i, w] of [...WINDOWS].reverse().entries()) {
    g.fillStyle = t("--color-raise");
    g.strokeStyle = t("--color-dim");
    g.beginPath();
    g.roundRect(w.x, w.y, w.w, w.h, 8);
    g.fill();
    g.stroke();
    g.fillStyle = t("--color-frost");
    g.font = `600 14px ${t("--font-sans")}`;
    g.fillText(w.title, w.x + 16, w.y + 26);
    g.fillStyle = t(i ? "--viz-1" : "--viz-3");
    for (let r = 0; r < 6; r++) g.fillRect(w.x + 16, w.y + 52 + r * 44, (w.w - 32) * (0.35 + ((r * 37) % 60) / 100), 22);
  }
  g.fillStyle = t("--color-abyss");
  g.fillRect(0, H - 40, W, 40);
  return c;
}

const LIVE: LiveTake = {
  id: "demo", kind: "video", phase: "recording", ms: 84_000, count: 3, mic: true, sound: true, camera: false, me: 0.62, others: 0.2, engine: "server", unwritten: false, said: null, missed: 0,
  note: "Walkthrough of the new budget sheet for the board.",
  moments: [
    { id: "a", at: 12_000, text: "Totals row is wrong for March", tag: "note" },
    { id: "b", at: 51_000, text: "Ask finance for the March invoice", tag: "action" },
  ],
  lines: [
    { at: 2_000, who: "me", text: "So this is the sheet we send to the board." },
    { at: 11_000, who: "me", text: "March doesn't add up, I'll mark that." },
  ],
};
const RECORDING = LIVE;
const MEETING: LiveTake = {
  ...LIVE, kind: "audio", ms: 1_512_000, me: 0.1, others: 0.7, note: "Weekly with the workshop.",
  moments: [
    { id: "a", at: 340_000, text: "Ship the second frame on Friday", tag: "decision" },
    { id: "b", at: 820_000, text: "Who books the van?", tag: "question" },
  ],
  lines: [
    { at: 1_490_000, who: "others", text: "The second frame is ready to go out." },
    { at: 1_497_000, who: "me", text: "Then let's ship it on Friday." },
    { at: 1_503_000, who: "others", text: "Friday works, I'll tell the workshop." },
  ],
};

/** a recording as it looks while it runs, from words made up here: nothing is recorded */
function LiveState({ live, native }: { live: LiveTake; native?: boolean }) {
  return (
    <div className="clipboard-board f-room" inert>
      <div className="cb-room" />
      <div className="cb-top">
        <LiveControls live={live} native={native} />
      </div>
      <div className="cb-scroll">
        <LiveNotes live={live} />
      </div>
    </div>
  );
}

const TABS: TabOf<string>[] = [
  { id: "image", name: "Captures", glyph: <CaptureGlyph size={14} />, count: 12 },
  { id: "video", name: "Recordings", glyph: <VideoGlyph size={14} />, count: 3 },
  { id: "audio", name: "Meetings", glyph: <MeetingGlyph size={14} />, count: 0 },
  { id: "received", name: "Received", glyph: <DownloadGlyph size={14} />, count: 1 },
];

/** the window's smaller parts, to press: tabs at the widths it is pulled to, a check, a clip that landed, a drop */
function Parts({ picture }: { picture: string }) {
  const [tab, setTab] = useState("image");
  const [on, setOn] = useState(true);
  return (
    <div className="capture-demo-parts" data-capture-demo-parts>
      {["560", "400", "280"].map((width) => (
        <div key={width} className="clipboard-board f-room" data-width={width}>
          <div className="cb-room" />
          <Tabs tabs={TABS} picked={tab} onPick={setTab} />
          <div className="capture-demo-part">
            <Check on={on} onChange={setOn}>
              Keep a meeting's sound
            </Check>
          </div>
        </div>
      ))}
      <div className="clipboard-board f-room" data-width="400" data-clipboard-head-demo>
        <div className="cb-room" />
        {/* the tray's window, with Foundation's own open: its cross asks before both go */}
        <ClipboardHead onOpen={nothing} onAway={nothing} onDock={nothing} onQuit={async (sure) => (sure ? null : "Quit Foundation too?")} />
      </div>
      <div className="clipboard-board f-room">
        <div className="cb-room" />
        <div className="capture-demo-part clip is-landed">
          <span className="clip-face">
            <img src={picture} alt="" />
            <Landed />
          </span>
        </div>
      </div>
      <div className="clipboard-board f-room">
        <div className="cb-room" />
        <Well glyph={<CaptureGlyph size={22} />} />
      </div>
    </div>
  );
}

function StageAt({ frame, canvas, mode, pull, at, live }: { frame: string; canvas: HTMLCanvasElement; mode: PickMode; pull?: Rect; at?: { x: number; y: number }; live?: boolean }) {
  return (
    <div className="capture-demo-stage">
      <Stage
        info={INFO}
        frame={frame}
        inPlace
        start={live ? undefined : { mode, pull, at }}
        onPick={(p) => void keepPicture(INFO, canvas, p)}
        onCancel={() => {}}
      />
    </div>
  );
}

const WORKING: Run = {
  id: "2",
  at: Date.UTC(2026, 11, 31, 20, 12),
  task: "Reply to the caterer that we are twelve",
  who: "claude",
  hands: "free",
  state: "running",
  why: null,
  steps: [
    { t: 0.5, kind: "look", text: "Inbox" },
    { t: 3.1, kind: "think", text: "The caterer's message is open, so I can answer it here." },
    { t: 3.2, kind: "act", text: "Press “Reply”" },
    { t: 6.4, kind: "act", text: "Type 42 characters into “Message”" },
    { t: 6.5, kind: "say", text: "The reply is written. I'd like to send it." },
  ],
  asks: { n: 1, what: "Press “Send”", why: "This presses “Send”." },
};
const SAID: Run = { ...WORKING, asks: null };
const FAILED: Run = { ...SAID, id: "1", at: WORKING.at - 3_600_000, task: "Find last week's invoices", hands: "plan", state: "failed", why: "It kept trying the same thing, so it stopped.", steps: WORKING.steps.slice(0, 2) };
const nothing = () => {};

export function CaptureDemo() {
  const [screen, setScreen] = useState<{ canvas: HTMLCanvasElement; url: string } | null>(null);
  useEffect(() => {
    const canvas = paintScreen();
    const url = canvas.toDataURL("image/png");
    setScreen({ canvas, url });
  }, []);
  if (!screen) return null;
  return (
    <div className="capture-demo">
      <div className="capture-demo-row">
        <figure>
          <StageAt frame={screen.url} canvas={screen.canvas} mode="region" live />
          <figcaption>Live: pull a region, press a window, or take the screen. It lands on the board.</figcaption>
        </figure>
      </div>
      <div className="capture-demo-row is-states">
        <figure>
          <StageAt frame={screen.url} canvas={screen.canvas} mode="region" pull={{ x: 560, y: 200, w: 420, h: 250 }} />
          <figcaption>Region, pulled</figcaption>
        </figure>
        <figure>
          <StageAt frame={screen.url} canvas={screen.canvas} mode="window" at={{ x: 300, y: 300 }} />
          <figcaption>Window, under the pointer</figcaption>
        </figure>
        <figure>
          <StageAt frame={screen.url} canvas={screen.canvas} mode="screen" />
          <figcaption>Screen</figcaption>
        </figure>
      </div>
      <div className="capture-demo-boards">
        <figure className="capture-demo-board" data-capture-demo-board>
          <ClipBoard />
          <figcaption>The clipboard, live: Capture, Record and Meeting work here. What opens is only what is switched on, and only on the press.</figcaption>
        </figure>
        <figure>
          <LiveState live={RECORDING} native />
          <figcaption>Recording the screen and a voice in the desktop app, with notes taken as it goes</figcaption>
        </figure>
        <figure>
          <LiveState live={MEETING} />
          <figcaption>A meeting: the person and the others, written down as they speak</figcaption>
        </figure>
      </div>
      <div className="capture-demo-row" data-capture-demo-control>
        <figure className="f-room clipboard-board ct-demo">
          <ControlPane runs={[WORKING, FAILED]} minds={["practice", "claude"]} onAway={nothing} />
        </figure>
        <figure className="ct-demo-said">
          <ControlNote run={WORKING} onOpen={nothing} onStop={nothing} onAway={nothing} />
          <ControlNote run={SAID} onOpen={nothing} onStop={nothing} onAway={nothing} />
          <ControlNote run={FAILED} onOpen={nothing} onStop={nothing} onAway={nothing} />
          <figcaption>Control at work, and what it did before. What it says and asks comes up at the screen's bottom left, over the taskbar.</figcaption>
        </figure>
      </div>
      <Parts picture={screen.url} />
      <p className="capture-demo-words">Its parts, to press: every tab stays in reach at 560, 400 and 280 px, a check, the tray window's first row (the arrow puts it away, the cross quits), a clip dropped somewhere that took it, and a picture held over the board.</p>
      <div className="capture-demo-row" data-capture-demo-phases>
        {(["choosing", "counting", "recording", "paused", "saving"] as const).map((phase) => (
          <div key={phase} className="cb-pill f-room">
            <LiveStrip live={{ ...RECORDING, phase }} />
          </div>
        ))}
        <p className="capture-demo-words">The same recording, when the clipboard is closed: each state, and its way out.</p>
      </div>
      <RecorderHost />
    </div>
  );
}
