/**
 * `#/design` → Floor → The capture clipboard: the real stage and the real board, on a drawn
 * stand-in for a screen. Nothing here reads the screen: the "screen" is painted from the page's
 * own tokens, and a pick on it is kept like any capture, so the board beside it is the live one.
 */
import { useEffect, useState } from "react";
import type { FrameInfo, PickMode, Rect } from "../capture/clip";
import { ClipBoard } from "../capture/ClipBoard";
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

function StageAt({ frame, canvas, mode, pull, at, live }: { frame: string; canvas: HTMLCanvasElement; mode: PickMode; pull?: Rect; at?: { x: number; y: number }; live?: boolean }) {
  return (
    <div className="capture-demo-stage">
      <Stage
        info={INFO}
        frame={frame}
        inPlace
        start={live ? undefined : { mode, pull, at }}
        onPick={(p) => void (p.kind === "image" && keepPicture(INFO, canvas, p))}
        onCancel={() => {}}
      />
    </div>
  );
}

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
      <figure className="capture-demo-board" data-capture-demo-board>
        <ClipBoard />
        <figcaption>Clipboard · Press Camera off to preview the room. Choose a position, then press Video to share a screen.</figcaption>
      </figure>
    </div>
  );
}
