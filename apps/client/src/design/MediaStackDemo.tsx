import { useState, type CSSProperties, type ReactNode } from "react";
import { CropEditor, MediaTray, Picture, StackEdges } from "../components/MediaView";
import { addToStack, applyPatch, pictures, placePicture, setView, showPicture, stackIndex, stepStack, takeOut, WHOLE, type Crop, type StackCard } from "../lib/mediaStack";

/**
 * A picture's fit, crop and stack, on `#/design` ("Using a card"; components/MediaView.tsx, lib/mediaStack.ts):
 * the same classes and components the grid's picture cards use, drawn on synthetic pictures (gradients of the
 * data tokens, no files). The last specimen is live: its tray turns the stack, fits, crops, spreads and takes a
 * picture out, on this page only.
 */

/** a synthetic picture: a sky of one data hue over a ground of another, a sun, and a horizon (so a crop shows) */
const SCENES = [
  { w: 1600, h: 1000, a: "--viz-1", b: "--viz-3" },
  { w: 1000, h: 1250, a: "--viz-5", b: "--viz-2" },
  { w: 1200, h: 1200, a: "--viz-7", b: "--viz-4" },
  { w: 1800, h: 900, a: "--viz-6", b: "--viz-8" },
];
const sceneStyle = (i: number): CSSProperties => {
  const s = SCENES[i % SCENES.length];
  return {
    background: `radial-gradient(circle at 70% 32%, var(--color-over-room) 0 7%, transparent 7.5%), linear-gradient(to bottom, var(${s.a}) 0 62%, var(${s.b}) 62% 100%)`,
  };
};
const srcOf = (i: number) => `demo:${i}`;
const sceneOf = (src: string) => Number(src.slice(5)) || 0;

function DemoPicture({ card, w, h, cropping, overlay }: { card: StackCard; w: number; h: number; cropping?: boolean; overlay?: ReactNode }) {
  const all = pictures(card);
  const pic = all[stackIndex(card, all.length)];
  const i = sceneOf(pic.src);
  const s = SCENES[i % SCENES.length];
  return (
    <div className={"media-host" + (pic.fit === "contain" && !cropping ? " is-contain" : "")} style={{ width: w, height: h }}>
      {/* a gradient has no proportions of its own to fit by, so it is always placed (uncropped: the whole picture) */}
      <Picture frame={{ w, h }} natural={{ w: s.w, h: s.h }} crop={cropping ? WHOLE : (pic.crop ?? WHOLE)} fit={cropping ? "contain" : pic.fit}>
        {(size) => <i className="media-demo-pic" style={{ ...size, ...sceneStyle(i) }} />}
      </Picture>
      {overlay}
      {all.length > 1 && !cropping && <span className="media-stack-count">{all.length}</span>}
    </div>
  );
}

/** a picture card's face as the grid draws it (ObjectFrame `icons` chrome), at rest or with its tray out */
function Frame({ card, w, h, tray, state = "", cardClass = "" }: { card: StackCard; w: number; h: number; tray?: React.ReactNode; state?: string; cardClass?: string }) {
  const n = pictures(card).length;
  return (
    <div className={`frame-anchor chrome-icons oncall-static${tray ? " has-tray" : ""}${state ? ` ${state}` : ""}`} style={{ width: w }}>
      <div className={`frame-card media-card${n > 1 ? " is-stack" : ""}${cardClass ? ` ${cardClass}` : ""}`}>
        <div className="frame-body media-body">
          <DemoPicture card={card} w={w} h={h} cropping={cardClass.includes("is-cropping")} />
        </div>
        {tray && <div className="frame-tray">{tray}</div>}
        {n > 1 && <StackEdges count={n} />}
      </div>
    </div>
  );
}

const pic = (i: number, more: Partial<StackCard> = {}): StackCard => ({ src: srcOf(i), name: `Rig photo ${i + 1}.jpg`, w: 280, h: 200, media: "image", ...more });
const stackOf = (n: number) => {
  let s = pic(0);
  for (let i = 1; i < n; i++) s = applyPatch(s, addToStack(s, pic(i)));
  return applyPatch(s, showPicture(s, 0));
};

export function MediaStackDemo() {
  const [card, setCard] = useState<StackCard>(() => stackOf(4));
  const [draft, setDraft] = useState<Crop | null>(null);
  const [spread, setSpread] = useState(false);
  const all = pictures(card);
  const at = stackIndex(card, all.length);
  const shown = all[at];
  const W = 300;
  const H = 210;
  const edit = (patch: Partial<StackCard>) => setCard((c) => applyPatch(c, patch));
  const natural = SCENES[sceneOf(shown.src) % SCENES.length];

  return (
    <div className="adapt-row" data-media-demo>
      <div className="oncall-cell">
        <Frame card={pic(0)} w={220} h={220} />
        <div className="effect-label">Fill (the default): the picture covers its frame, its edges cut</div>
      </div>
      <div className="oncall-cell">
        <Frame card={pic(0, { fit: "contain" })} w={220} h={220} />
        <div className="effect-label">Fit whole: all of it in the frame, the well beside it</div>
      </div>
      <div className="oncall-cell">
        <Frame card={pic(0, { crop: { x: 0.55, y: 0.12, w: 0.3, h: 0.45 } })} w={220} h={220} />
        <div className="effect-label">Cropped: the part kept (the sun) fills the frame, in the picture's own proportions</div>
      </div>
      <div className="oncall-cell">
        <Frame card={stackOf(3)} w={220} h={160} />
        <div className="effect-label">A stack at rest: the edges of the pictures under it and how many; drag a picture onto another to make one</div>
      </div>
      <div className="oncall-cell">
        <Frame card={pic(2)} w={220} h={160} state="is-stack-target" />
        <div className="effect-label">A picture held over another's face: the one that would take it lights and says so; letting go stacks</div>
      </div>
      <div className="oncall-cell is-live-media">
        <div className={`frame-anchor chrome-icons oncall-static has-tray is-hover`} style={{ width: W }}>
          <div className={`frame-card media-card ctx-active${all.length > 1 ? " is-stack" : ""}${draft ? " is-cropping" : ""}${spread && all.length > 1 ? " is-spread" : ""}`}>
            <div className="frame-body media-body">
              <DemoPicture
                card={card}
                w={W}
                h={H}
                cropping={!!draft}
                overlay={draft && <CropEditor box={placePicture({ w: W, h: H }, natural, WHOLE, "contain").clip} crop={draft} getScale={() => 1} onChange={setDraft} />}
              />
            </div>
            <div className="frame-tray">
              <MediaTray
                name={shown.name}
                count={all.length}
                at={at}
                fit={shown.fit}
                cropped={!!shown.crop}
                cropping={!!draft}
                viewer={false}
                spread={spread}
                thumb={(i) => <i style={sceneStyle(sceneOf(all[i].src))} />}
                onFit={(fit) => edit(setView(card, at, { fit }))}
                onCrop={() => setDraft(shown.crop ?? WHOLE)}
                onCropDone={() => {
                  if (draft) edit(setView(card, at, { crop: draft }));
                  setDraft(null);
                }}
                onCropCancel={() => setDraft(null)}
                onCropReset={() => (draft ? setDraft(WHOLE) : edit(setView(card, at, { crop: null })))}
                onStep={(d) => edit(stepStack(card, d))}
                onShow={(i) => edit(showPicture(card, i))}
                onSpread={() => setSpread((s) => !s)}
                onTakeOut={() => {
                  const took = takeOut(card, at);
                  // on the page there's no grid to put it on: the stack is dealt again once it's down to one
                  setCard(took && pictures(applyPatch(card, took.patch)).length > 1 ? applyPatch(card, took.patch) : stackOf(4));
                }}
              />
            </div>
            {all.length > 1 && <StackEdges count={all.length} />}
          </div>
        </div>
        <div className="effect-label">Live, with its tray out: the previous and the next, Fill or Fit whole, Crop (drag the frame or a handle, then Done), Spread to jump, Take this one out</div>
      </div>
    </div>
  );
}
