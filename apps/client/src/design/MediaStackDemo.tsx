import { useState, type CSSProperties, type ReactNode } from "react";
import { FlipGlyph, MoreDots, Picture, StackPile } from "../components/MediaView";
import { ExpandGlyph } from "../components/Fullscreen";
import { pileUnder, WHOLE, type Crop, type Fit } from "../lib/mediaStack";

/**
 * A picture and a pile, on `#/design` ("Using a card"; components/MediaView.tsx, lib/mediaStack.ts), drawn with the
 * classes the grid's picture cards wear. 2026-12-10 (Josh: "we have a lot of good photos … we should change the
 * default photos"): the specimens are the company's own renders, kept on this machine only in
 * public/design-photos (git-ignored: the repo is public); where they're missing the frame shows a quiet ground.
 *
 * At rest a picture is only the picture; under the pointer its pill floats under its bottom right (a pile's: which one
 * of how many, which is the flip, its neuron view, More). A pile is its pictures, each at its own tilt; its top one
 * comes off by the glass grab bar at its top edge, and on the bar it lifts off the pile a little.
 */

const PHOTOS = [
  { src: "/design-photos/photo-1.jpg", w: 1400, h: 788, name: "Airform among the planting.jpg" },
  { src: "/design-photos/photo-2.jpg", w: 1311, h: 738, name: "Agrivoltaics.jpg" },
  { src: "/design-photos/photo-3.jpg", w: 1400, h: 934, name: "Rooftop gardens.jpg" },
  { src: "/design-photos/photo-4.jpg", w: 812, h: 994, name: "Airform Max.jpg" },
  { src: "/design-photos/photo-5.jpg", w: 1400, h: 788, name: "Airform array.jpg" },
  { src: "/design-photos/photo-6.jpg", w: 1400, h: 788, name: "Port infrastructure.jpg" },
];

/** a photo of the set, or (missing on this machine) nothing over the frame's quiet ground */
function Photo({ i, style }: { i: number; style?: CSSProperties }) {
  const p = PHOTOS[i % PHOTOS.length];
  return <img className="media-demo-photo" src={p.src} alt={p.name} style={style} draggable={false} decoding="async" onError={(e) => e.currentTarget.classList.add("is-missing")} />;
}

interface Spec {
  w: number;
  h: number;
  /** the pictures it holds, by index into PHOTOS; the first is on top */
  pics: number[];
  fit?: Fit;
  crop?: Crop;
  /** the pointer on it: its pill out, a pile's grab bar showing */
  hover?: boolean;
  /** the pointer on the grab bar: the top picture lifted off the pile */
  lift?: boolean;
  state?: string;
  /** which one of the pile is on top, from 0 (its index says it) */
  at?: number;
  onFlip?(): void;
}

function PictureCard({ w, h, pics, fit, crop, hover, lift, state, at = 0, onFlip }: Spec) {
  const top = PHOTOS[pics[0] % PHOTOS.length];
  const many = pics.length > 1;
  const pill: ReactNode = (
    <div className="frame-header">
      <div className="header-actions">
        {many && (
          <button type="button" className="media-stack-count media-flip" aria-label={`Picture ${at + 1} of ${pics.length}: flip to the next`} onClick={onFlip}>
            <FlipGlyph key={at} />
            <b key={`n${at}`}>{at + 1}</b>
            <i>/</i>
            {pics.length}
          </button>
        )}
        {/* full screen: the picture, or the pile as a gallery; Neuron view is in More (2026-12-11) */}
        <button type="button" className="icon-btn fs-open" aria-label={many ? "See them all" : "See the picture"} data-tip={many ? "See them all" : "See the picture"}>
          <ExpandGlyph />
        </button>
        <button type="button" className="icon-btn media-more" aria-label="More">
          <MoreDots />
        </button>
      </div>
    </div>
  );
  return (
    <div className={`frame-anchor bar-rise oncall-static${hover ? " is-hover" : ""}${state ? ` ${state}` : ""}`} style={{ width: w }}>
      <div className={`frame-card media-card has-pill${many ? " is-stack" : ""}`}>
        {pill}
        <div className="frame-body media-body">
          <div className={`media-host media-demo-host${fit === "contain" ? " is-contain" : ""}${lift ? " is-lift" : ""}`} style={{ width: w, height: h }}>
            <Picture frame={{ w, h }} natural={{ w: top.w, h: top.h }} crop={crop ?? WHOLE} fit={fit}>
              {(size) => <Photo i={pics[0]} style={size} />}
            </Picture>
            {many && (
              <button type="button" className="media-take" aria-label="Take this picture out: drag it off the pile">
                <i className="media-grabber" />
                <span className="media-take-arrow" aria-hidden>
                  <svg width="10" height="12" viewBox="0 0 10 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 11V1.5M1.5 5 5 1.5 8.5 5" />
                  </svg>
                </span>
                <span className="media-take-hint" aria-hidden>
                  Drag off the pile
                </span>
              </button>
            )}
          </div>
        </div>
        {many && <StackPile under={pileUnder(pics.length, 0).map((k) => k)} thumb={(k) => <Photo i={pics[k]} />} />}
      </div>
    </div>
  );
}

export function MediaStackDemo() {
  // the live pile: a press on its index turns to the next, as on the grid
  const [at, setAt] = useState(0);
  const pile = [2, 0, 1, 4];
  const order = [...pile.slice(at), ...pile.slice(0, at)];
  const flip = () => setAt((a) => (a + 1) % pile.length);
  return (
    <div className="adapt-row media-demo-row" data-media-demo>
      <div className="oncall-cell">
        <PictureCard w={260} h={170} pics={[0]} />
        <div className="effect-label">A picture at rest: only the picture, its corners the card's, no bar and no stroke</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={260} h={170} pics={[0]} hover />
        <div className="effect-label">The pointer on it: a small glass pill under its bottom right, its neuron view and More; the picture is the handle</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={200} h={200} pics={[3]} />
        <div className="effect-label">Fill (the default): the picture covers its frame, its edges cut</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={200} h={200} pics={[1]} fit="contain" />
        <div className="effect-label">Fit whole: all of it in the frame, the well beside it</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={200} h={200} pics={[2]} crop={{ x: 0.3, y: 0.25, w: 0.4, h: 0.55 }} />
        <div className="effect-label">Cropped: the part kept fills the frame; the file is never changed</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={280} h={180} pics={[2, 0, 1, 4]} />
        <div className="effect-label">A pile at rest: the pictures under the top one, each itself at its own small tilt, a few px off its neighbour; one soft shade each</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={280} h={180} pics={[2, 0, 1, 4]} hover />
        <div className="effect-label">The pointer on it: the pill (which one of how many, which is the flip; its neuron view; More) and the glass grab bar at its top edge</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={280} h={180} pics={[2, 0, 1, 4]} hover lift />
        <div className="effect-label">On the grab bar: it widens and the top picture lifts off the pile, leaning, its shade deeper; drag it and that one comes off</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={220} h={150} pics={[5]} state="is-stack-target" />
        <div className="effect-label">A picture held over another's face: the one that would take it lights and says so; letting go stacks</div>
      </div>
      <div className="oncall-cell">
        <PictureCard w={300} h={200} pics={order} at={at} hover onFlip={flip} />
        <div className="effect-label">Live: press its index to flip to the next; the number rolls and the mark's cards trade places</div>
      </div>
    </div>
  );
}
