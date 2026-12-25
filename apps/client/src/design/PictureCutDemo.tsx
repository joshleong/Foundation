import { useEffect, useState } from "react";
import { CardPill } from "../components/CardChrome";
import { cutOut } from "../lib/pictureCut";

/**
 * A picture without its background, on `#/design` ("Using a card"; components/PictureCut.tsx, protocol picturecut.ts).
 * The product is made up and drawn here, on a white sheet as a photo of one is, and the cut is the real one: what
 * "Remove background" does to it on this computer, by day and by night.
 */

const W = 640;
const H = 480;

/** a small white appliance on a dark foot, in a soft light with its shadow under it */
function sheet(): string {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  // greys of the one white that is the same by day and by night: a photo does not follow the room
  const white = getComputedStyle(document.documentElement).getPropertyValue("--color-over-room").trim();
  const grey = (v: number, a = 1) => `color-mix(in srgb, color-mix(in srgb, ${white} ${(v / 2.55).toFixed(2)}%, black) ${a * 100}%, transparent)`;
  const wash = (x0: number, y0: number, x1: number, y1: number, ...stops: string[]) => {
    const s = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((v, i) => s.addColorStop(i / (stops.length - 1), v));
    return s;
  };
  g.fillStyle = grey(255);
  g.fillRect(0, 0, W, H);
  g.save();
  g.filter = "blur(12px)";
  g.fillStyle = grey(0, 0.32);
  g.beginPath();
  g.ellipse(320, 404, 150, 12, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  const box = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  };
  box(204, 380, 232, 24, 8, wash(204, 0, 436, 0, grey(30), grey(70), grey(34)));
  box(180, 70, 280, 318, 44, wash(180, 0, 460, 0, grey(172), grey(232), grey(238), grey(184)));
  box(206, 300, 228, 74, 18, wash(0, 300, 0, 374, grey(58), grey(34)));
  for (let i = 0; i < 9; i++) box(222, 310 + i * 6.4, 196, 2, 1, grey(96));
  g.fillStyle = wash(260, 120, 380, 250, grey(38), grey(84));
  g.beginPath();
  g.arc(320, 184, 66, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = wash(280, 140, 360, 230, grey(252), grey(214));
  g.beginPath();
  g.arc(320, 184, 46, 0, Math.PI * 2);
  g.fill();
  return c.toDataURL("image/png");
}

export function PictureCutDemo() {
  const [pics, setPics] = useState<{ before: string; after?: string }>();
  useEffect(() => {
    let live = true;
    let made: string | undefined;
    const before = sheet();
    setPics({ before });
    void cutOut(before, { shadow: true, also: [] }).then((r) => {
      if (!live || !r.ok) return;
      made = URL.createObjectURL(r.png);
      setPics({ before, after: made });
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, []);
  const card = (src: string | undefined, cut: boolean, selected?: boolean) => (
    <div className="frame-anchor chrome-icons oncall-static" style={{ width: 280 }}>
      <div className={`frame-card media-card has-pill${cut ? " is-clear is-cutout" : ""}${selected ? " ctx-active" : ""}`}>
        {selected && (
          <CardPill>
            <span className="media-crop-acts media-cut-acts">
              <button type="button" className="rich-btn is-word is-on">Keep</button>
              <button type="button" className="rich-btn is-word">Cancel</button>
              <button type="button" className="rich-btn is-word media-cut-more is-on" aria-pressed>Shadow</button>
              <button type="button" className="rich-btn is-word media-cut-more" aria-pressed={false}>Gaps</button>
            </span>
          </CardPill>
        )}
        <div className="frame-body media-body">
          <div className="media-host" style={{ width: 280, height: 210 }}>
            {src && <img className="is-loaded is-fit-whole" src={src} alt="A made-up appliance" style={{ width: 280, height: 210 }} draggable={false} />}
          </div>
        </div>
      </div>
    </div>
  );
  return (
    <div className="adapt-row media-demo-row" data-media-demo data-cut-demo={pics?.after ? "done" : "cutting"}>
      <div className="oncall-cell">
        {card(pics?.before, false)}
        <div className="effect-label">A product on a white sheet, as it was uploaded</div>
      </div>
      <div className="oncall-cell">
        {card(pics?.after, true, true)}
        <div className="effect-label">Remove background: looked at where it will stand before it is kept. Press anything left behind to clear it.</div>
      </div>
      <div className="oncall-cell">
        {card(pics?.after, true)}
        <div className="effect-label">Kept: no paper and no edge. Its soft shadow is black, so night doesn't show it. The original stays; More puts it back.</div>
      </div>
    </div>
  );
}
