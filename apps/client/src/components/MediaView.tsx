import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isNight, onNight } from "@foundation/ui";
import {
  drawnScale,
  getState,
  MediaMeta,
  moveMedia,
  removeMedia,
  resizeMedia,
  setMediaFlag,
  setMediaView,
  showMediaPicture,
  stackMedia,
  subscribe,
  takeFromStack,
  CONTENT_PAD,
} from "../state/store";
import { getUi, useUi } from "../state/ui";
import { ObjectFrame, type DropOnto } from "./ObjectFrame";
import {
  canStack,
  CROP_GRIPS,
  dragCrop,
  isStackable,
  pictures,
  pileUnder,
  stackTilt,
  placePicture,
  stackIndex,
  WHOLE,
  type Box,
  type Crop,
  type CropGrip,
  type Fit,
} from "../lib/mediaStack";
import "./media-card.css";
import { clipActs, removeCard } from "./cardMenu";
import { noteMenuItems } from "../shell/CardNotes";
import type { MenuItem } from "./menuLayout";

import { openNeuron } from "../neuron/open";
import { requestSnap } from "../state/store";
import { openContextMenu } from "./ContextMenu";
import { toggleFullscreen } from "../lib/cardUse";
import { useFileSrc } from "../lib/fileSrc";
import { useCardUpload, type CardUpload } from "../lib/uploads";
import { fetchFile } from "../lib/api";
import { camera, FAR_ZOOM, onCamera } from "../state/camera";
import { useCalmAdmit } from "../lib/calm";
import { arrivalStep } from "../lib/arrival";
import { aheadScale, cameraCalm, CALM_MS, watchAhead } from "../lib/viewAhead";
import {
  isLocalDataUrl,
  peekCachedImage,
  peekShedImage,
  retainCachedImage,
  viewportDistance,
  type CachedImageEntry,
} from "../lib/imageCache";
import {
  isLodDisabled,
  isSkippableImage,
  levelToTier,
  loadProgressiveImage,
  LOD_WIDTHS,
  nextLevel,
} from "../lib/imageLod";
import "./progressive-image.css";
import { VideoNoteCard, VoiceNoteCard } from "../notes/NoteCards";
import { YouTubeCard } from "./YouTubeCard";

/** Off-screen grace period before an image card sheds its GPU texture down to its tiny 64/256 tier. */
const VRAM_SHED_MS = 2500;
/** how long a picture goes on easing after its sharp level replaces the stand-in: the focus (--dur-quick) and the longest wait of the wave (lib/arrival.ts) */
const SETTLE_MS = 160 + 6 * 40 + 60;

interface Props {
  item: MediaMeta;
  pos: { x: number; y: number };
  isActive: boolean;
  getScale(): number;
}

/** a group of a menu, with the line under it when it has anything */
const withDivider = (items: MenuItem[]): MenuItem[] => (items.length ? [...items, { divider: true }] : []);

/**
 * A media card: a picture, a video, or (2026-11-25) a voice or video note and a sound, which are players
 * (notes/NoteCards.tsx). A note never autoplays and plays with its sound: it is not a video that starts when
 * the camera is calm, and a sound has no picture to load levels for.
 */
export const MediaView = memo(function MediaView(props: Props) {
  if (props.item.media === "audio") return <VoiceNoteCard {...props} />;
  if (props.item.note) return <VideoNoteCard {...props} />;
  if (props.item.embed?.site === "youtube") return <YouTubeCard {...props} />;
  return <PictureView {...props} />;
});

const PictureView = memo(function PictureView({ item, pos, isActive, getScale }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const image = item.media === "image";
  const viewer = useUi().role === "viewer";
  // a stack (lib/mediaStack.ts): every picture, its own first, and the one that shows. A viewer can't write the
  // board, so a viewer turns through a stack on this screen alone (`peek`)
  const all = useMemo(() => pictures(item), [item]);
  const [peek, setPeek] = useState<number | null>(null);
  const at = peek !== null && peek < all.length ? peek : stackIndex(item, all.length);
  const pic = all[at];
  const many = image && all.length > 1;
  const turn = (delta: number) => (viewer ? setPeek((((at + delta) % all.length) + all.length) % all.length) : showMediaPicture(item.id, { step: delta }));
  // cropping: the crop being drawn, until Done (or Enter) keeps it and Esc drops it
  const [cropDraft, setCropDraft] = useState<Crop | null>(null);
  const cropping = cropDraft !== null;
  const natural = useNatural(image ? pic.src : null);
  // a picture is drawn from the smallest server/cached tier that's sharp at its drawn size,
  // reveals from a w=64 micro-preview on cold loads, and sheds VRAM after leaving the viewport
  const prog = useProgressiveMedia(image ? pic.src : null, pic.name, item.w, hostRef);
  // a video only while it's near the screen: off screen it gives back its decoder and its frames
  // a video mounts once the camera is calm near it (lib/calm.ts), and lets go 5 s after it leaves
  const nearVideo = useCalmAdmit(useNear(hostRef, !image, 0, 5000));
  // still going up to the server from this screen (lib/ingest.ts): the card says so
  const uploading = useCardUpload(item.id);
  // shared media lives on the server (/files/…): fallback for ?nolod / SVG / GIF / external non-CORS / videos
  const original = useFileSrc(image ? pic.src : item.src, image ? prog.fallbackOriginal : nearVideo);
  const desiredUrl = image ? (prog.fallbackOriginal ? original : prog.url) : nearVideo ? original : undefined;
  const shown = useDecoded(image ? desiredUrl : undefined);
  const isShowingPreview = image && Boolean(shown) && prog.isPreview && shown === prog.url;
  const [loaded, setLoaded] = useState(() => Boolean(image && prog.instantSharp));
  // a drawing on a clear ground can be shown inverted on a dark one (headers/worker know; else read once)
  const needAlphaProbe = image && prog.alpha === null && (prog.fallbackOriginal || prog.url !== undefined);
  const read = useHasAlpha(needAlphaProbe ? pic.src : null, pic.name);
  const clear = prog.alpha !== null ? prog.alpha : read;
  const night = useNight();

  // How it arrives (2026-11-25). A picture that was in memory when its card mounted is simply there. A cold one
  // fades in from its well as the 64 px stand-in, blurred, and the sharp level then comes into focus over it; the
  // focus used to be a pop (the transition went away with the stand-in's class), so the card stays "settling" for
  // the length of it. And it waits a few steps by its distance from the middle of the screen (lib/arrival.ts), so
  // a section's pictures fill as a wave from the centre, not in the order their fetches happen to land
  const [cold] = useState(() => image && !prog.instantSharp);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (cold) setStep(arrivalStep(viewportDistance(hostRef.current)));
  }, [cold]);
  const [settling, setSettling] = useState(false);
  const wasPreview = useRef(false);
  useEffect(() => {
    if (isShowingPreview) {
      wasPreview.current = true;
      return;
    }
    if (!wasPreview.current) return;
    wasPreview.current = false;
    setSettling(true);
    const t = window.setTimeout(() => setSettling(false), SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [isShowingPreview]);

  // Keep loaded true once a cached sharp URL is shown immediately
  useEffect(() => {
    if (image && prog.instantSharp && !loaded) setLoaded(true);
  }, [image, prog.instantSharp, loaded]);

  // keep the <video> element in line with the autoplay/mute flags
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = item.muted;
    if (item.autoplay) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [item.autoplay, item.muted, nearVideo]);

  // an autoplaying video plays only while it's on screen and the board isn't drawn small (2026-11-24): each playing
  // frame is a repaint, and a studio's clips played on at 12 % a screen away. Paused, it holds its frame: its poster
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !item.autoplay || typeof IntersectionObserver === "undefined") return;
    let onScreen = false;
    let far = camera.scale < FAR_ZOOM;
    const set = () => {
      const want = onScreen && !far;
      if (want === !v.paused) return;
      if (want) void v.play().catch(() => {});
      else v.pause();
    };
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      set();
    });
    io.observe(v);
    const off = onCamera((c) => {
      const f = c.scale < FAR_ZOOM;
      if (f === far) return;
      far = f;
      set();
    });
    return () => {
      io.disconnect();
      off();
    };
  }, [item.autoplay, nearVideo]);

  // a stack turns with the arrow keys while it is the card that's held (and nothing is being typed or cropped)
  useEffect(() => {
    if (!isActive || !many || cropping) return;
    const key = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (getState().focusLevel !== "object") return;
      e.preventDefault();
      turn(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // a crop is drawn on the picture that showed when it began: if another comes to show (someone turned the
  // stack), the crop is dropped
  const cropFor = useRef(at);
  useEffect(() => {
    if (cropping && cropFor.current !== at) setCropDraft(null);
  }, [at, cropping]);
  const startCrop = () => {
    cropFor.current = at;
    setCropDraft(pic.crop ?? WHOLE);
  };
  const keepCrop = () => {
    if (cropDraft) setMediaView(item.id, at, { crop: cropDraft });
    setCropDraft(null);
  };
  // Enter keeps, Esc drops; a press anywhere off the card keeps it too (as a name being typed keeps on a click away)
  useEffect(() => {
    if (!cropping) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter") keepCrop();
      else setCropDraft(null);
    };
    const away = (e: PointerEvent) => {
      if (!hostRef.current?.closest(".frame-anchor")?.contains(e.target as Node)) keepCrop();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", away, true);
    };
  });

  // A pile is taken apart by hand (2026-12-09, Josh: "being able to be moved as a group with a handle, but also
  // being able to remove one image at a time"): the bar moves the whole pile; a drag on its face lifts the top
  // picture off (it follows the pointer, the pile showing under where it lay) and puts it down where it is let go,
  // as a card of its own. Let go back on the pile, or Esc, and it is back on top.
  const [peel, setPeel] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const peelRef = useRef<{ id: number; x0: number; y0: number; dx: number; dy: number; on: boolean } | null>(null);
  const peelHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || !hostRef.current) return;
      e.stopPropagation();
      const r = hostRef.current.getBoundingClientRect();
      peelRef.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false };
      // held from the press: the corner's tab is small, and the pointer leaves it before a drag is told from a press
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic */
      }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const p = peelRef.current;
      if (!p || p.id !== e.pointerId) return;
      if (!p.on) {
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6) return;
        p.on = true;
      }
      const r = hostRef.current?.getBoundingClientRect();
      if (r) setPeel({ x: e.clientX - p.dx, y: e.clientY - p.dy, w: r.width, h: r.height });
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const p = peelRef.current;
      peelRef.current = null;
      if (!p || !p.on) return;
      setPeel(null);
      const host = hostRef.current;
      if (!host) return;
      const r = host.getBoundingClientRect();
      // back on the pile (the pointer still on its face): nothing changes
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
      const content = host.closest<HTMLElement>(".section-content")?.getBoundingClientRect();
      const s = getScale() || 1;
      takeFromStack(item.id, at, content ? { x: (e.clientX - p.dx - content.left) / s - CONTENT_PAD, y: (e.clientY - p.dy - content.top) / s - CONTENT_PAD } : undefined);
    },
    onPointerCancel: () => {
      peelRef.current = null;
      setPeel(null);
    },
  };
  useEffect(() => {
    if (!peel) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      peelRef.current = null;
      setPeel(null);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [!!peel]); // eslint-disable-line react-hooks/exhaustive-deps

  // A picture that comes onto the pile lands on it (2026-12-09, Josh: "it should go to the top of the stack and
  // settle down … a little springier"): the top picture drops from a little above and larger, turned as it was
  // carried, and settles square on a spring. Turning to another picture is the same, smaller. Not with reduced motion.
  const pileWas = useRef({ n: all.length, at });
  useEffect(() => {
    const was = pileWas.current;
    pileWas.current = { n: all.length, at };
    const el = hostRef.current;
    if (!el || !many || (was.n === all.length && was.at === at) || typeof el.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const dropped = all.length > was.n;
    const spring = getComputedStyle(document.documentElement).getPropertyValue("--ease-spring").trim() || "ease-out";
    el.animate(
      dropped
        ? [
            { translate: "0 -26px", scale: "1.07", rotate: `${stackTilt(at)}deg`, offset: 0 },
            { translate: "0 0", scale: "1", rotate: "0deg", offset: 1 },
          ]
        : [
            { translate: "0 -10px", scale: "1.025", rotate: `${stackTilt(at) / 2}deg`, offset: 0 },
            { translate: "0 0", scale: "1", rotate: "0deg", offset: 1 },
          ],
      { duration: dropped ? 520 : 340, easing: spring },
    );
  }, [all.length, at, many]); // eslint-disable-line react-hooks/exhaustive-deps

  // More, on a picture's or a pile's pill: what can be done with it, Remove last (2026-12-09, Josh: "there are too
  // many options when selecting images … the grab handle which should be simpler should also have a ... option for
  // actual features of the image, render the image more simply without the animated grey context menu")
  const more = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fit = pic.fit ?? "cover";
    const canInvert = clear && (night || !!pic.invert);
    openContextMenu(
      r.left,
      r.bottom + 6,
      [
        // its notes first, and a line to add one (shell/CardNotes.tsx)
        ...withDivider(noteMenuItems(item.id, viewer)),
        ...(viewer
          ? []
          : [
              ...(many ? [{ icon: "⇱", label: "Take this picture out", action: () => void takeFromStack(item.id, at) }] : []),
              { icon: "◱", label: fit === "cover" ? "Fit whole" : "Fill the frame", action: () => setMediaView(item.id, at, { fit: fit === "cover" ? "contain" : "cover" }) },
              { icon: "⌗", label: "Crop…", action: startCrop },
              ...(pic.crop ? [{ icon: "↺", label: "Uncrop", action: () => setMediaView(item.id, at, { crop: null }) }] : []),
              ...(canInvert ? [{ icon: "◐", label: pic.invert ? "Show as it is" : "Invert on dark", action: () => setMediaView(item.id, at, { invert: !pic.invert }) }] : []),
              { divider: true as const },
            ]),
        { icon: "⧉", label: many ? "Copy the pile" : "Copy", action: () => clipActs.copy?.(item.id, false) },
        { icon: "◎", label: "Frame it", action: () => requestSnap({ kind: "object", id: item.id }) },
        ...(many ? [] : [{ icon: "⌬", label: "Neuron view", action: () => openNeuron({ kind: "card", id: item.id }) }]),
        { icon: "⤢", label: "Full screen", action: () => void toggleFullscreen(item.id) },
        ...(viewer ? [] : [{ divider: true as const }, { icon: "🗑", label: many ? "Delete the pile…" : "Remove", danger: true, action: () => void removeCard(item.id) }]),
      ],
      { kind: many ? "Pile" : "Image", name: many ? `${all.length} pictures` : pic.name, el: hostRef.current?.closest(".frame-card") ?? null },
    );
  };

  // dropped onto another picture's face in its section, a picture joins that picture's stack (ObjectFrame dropOnto)
  const dropOnto = useMemo(() => stackDropFor(item.id), [item.id]);
  const stackable = isStackable(item) && !viewer;

  const invert = image ? !!pic.invert : !!item.invert;
  // the chrome is a couple of round icons that slide out from behind the card on hover
  const icons =
    item.media === "image" ? (
      clear && (night || invert) && !viewer ? (
        <button
          className={"icon-btn" + (invert ? " is-on" : "")}
          data-tip={invert ? "Show as it is on dark" : "Invert on dark"}
          aria-label={invert ? "Show as it is on dark" : "Invert on dark"}
          aria-pressed={invert}
          onClick={() => setMediaView(item.id, at, { invert: !invert })}
        >
          <InvertGlyph />
        </button>
      ) : null
    ) : item.media === "video" ? (
      <button
        className={"frame-icon" + (item.muted ? "" : " is-on")}
        data-tip={item.muted ? "Turn sound on" : "Mute"}
        aria-label={item.muted ? "Turn sound on" : "Mute"}
        onClick={() => setMediaFlag(item.id, { muted: !item.muted })}
      >
        {item.muted ? <SoundGlyph off /> : <SoundGlyph />}
      </button>
    ) : null;

  return (
    <ObjectFrame
      id={item.id}
      title={item.name}
      pos={pos}
      width={item.w}
      float={item.float}
      isActive={isActive}
      getScale={getScale}
      onMove={(x, y) => moveMedia(item.id, x, y)}
      onResize={(dw, dh) => resizeMedia(item.id, item.w + dw, item.h + dh)}
      onRemove={() => removeMedia(item.id)}
      // a picture wears the bar every card wears (its name, the stack's place, frame it, full screen, remove) and is
      // still picked up anywhere on it; a video keeps its corner icons (a tap on it plays)
      chrome={image ? "bar" : "icons"}
      // a picture, and a pile, is picked up anywhere on it (2026-12-09, Josh: "grabbing the stack anywhere should move
      // the stack"); a pile's top picture is taken out by its own handle (TakeHandle, peelHandlers)
      grabBody={image}
      // a pile is picked up whole by the edges of the pictures showing under its top one, as by its menu's handle
      grabAt={many && !viewer ? ".media-pile" : undefined}
      headerExtras={
        image ? (
          <>
            {/* a pile's bar is a small menu beside it (media-card.css): flip to the next picture. The rest of what can be
                done with a pile is its right-click (cardMenu.ts) */}
            {cropping && (
              <span className="media-crop-acts">
                <button type="button" className="rich-btn is-word is-on" onClick={keepCrop} data-media-act="crop-done" data-tip="Keep this crop (Enter)">
                  Done
                </button>
                <button type="button" className="rich-btn is-word" onClick={() => setCropDraft(null)} data-media-act="crop-cancel" data-tip="Leave it as it was (Esc)">
                  Cancel
                </button>
              </span>
            )}
            {many && !cropping && (
              <>
                <button type="button" className="icon-btn media-flip" aria-label="Flip to the next picture" data-tip="Flip to the next picture (→)" data-media-act="flip" onClick={() => turn(1)}>
                  <FlipGlyph />
                </button>
                <button type="button" className="icon-btn media-more" aria-label="More for this pile" aria-haspopup="menu" data-tip="More" data-media-act="more" onClick={more}>
                  <MoreDots />
                </button>
              </>
            )}
            {!many && !cropping && (
              <button type="button" className="icon-btn media-more" aria-label="More for this image" aria-haspopup="menu" data-tip="More" data-media-act="more" onClick={more}>
                <MoreDots />
              </button>
            )}
          </>
        ) : undefined
      }
      icons={image ? undefined : icons}
      onTap={item.media === "video" ? () => setMediaFlag(item.id, { autoplay: !item.autoplay }) : undefined}
      bodyClass="media-body"
      cardClass={"media-card" + (clear ? " is-clear" : "") + (image ? " has-pill" : "") + (many ? " is-stack" : "") + (cropping ? " is-cropping" : "")}
      data={image ? { "media-id": item.id } : undefined}
      dropOnto={stackable ? dropOnto : undefined}
      overlay={
        many ? (
          <>
            <StackPile under={pileUnder(all.length, at)} thumb={(i) => <PileFace src={all[i].src} />} />
            {peel && createPortal(<div className="media-peel" style={{ left: peel.x, top: peel.y, width: peel.w, height: peel.h, rotate: `${stackTilt(at)}deg` }} aria-hidden><PileFace src={pic.src} /></div>, document.body)}
          </>
        ) : undefined
      }
    >
      <div
        ref={hostRef}
        className={"media-host" + (image && pic.fit === "contain" && !cropping ? " is-contain" : "") + (peel ? " is-peeled" : "")}
        style={{ width: item.w, height: item.h }}
      >
        {item.media === "image" ? (
          shown && (
            <Picture
              frame={{ w: item.w, h: item.h }}
              natural={natural.size}
              // cropping, the whole picture shows, fitted whole, under the crop being drawn
              crop={cropping ? WHOLE : pic.crop}
              fit={cropping ? "contain" : pic.fit}
            >
              {(size, how) => (
                <img
                  src={shown}
                  alt={pic.name}
                  className={
                    (loaded || isShowingPreview ? "is-loaded" : "") +
                    (isShowingPreview ? " f-img-preview" : "") +
                    (settling ? " f-img-settling" : "") +
                    (cold ? " f-img-cold" : "") +
                    (pic.invert ? " is-inverted" : "") +
                    (how ? ` ${how}` : "")
                  }
                  style={step ? ({ ...size, "--arrive-step": step } as CSSProperties) : size}
                  draggable={false}
                  decoding="async"
                  onLoad={(e) => {
                    setLoaded(true);
                    natural.read(e.currentTarget);
                  }}
                />
              )}
            </Picture>
          )
        ) : nearVideo ? (
          <video
            ref={videoRef}
            src={desiredUrl}
            style={{ width: item.w, height: item.h }}
            muted={item.muted}
            autoPlay={item.autoplay}
            preload="metadata"
            loop
            playsInline
          />
        ) : null}
        {cropping && cropDraft && (
          <CropEditor
            box={placePicture({ w: item.w, h: item.h }, natural.size, WHOLE, "contain").clip}
            crop={cropDraft}
            getScale={getScale}
            onChange={setCropDraft}
          />
        )}
        {many && !viewer && !cropping && (
          // the top picture's own handle, a quiet tab in its corner (2026-12-09, Josh: "simpler and more transparent …
          // doesn't have to be a big circle but should be grabbable in the corner of the image"): drag it and that
          // picture alone comes off the pile
          <button type="button" className="media-take" aria-label="Take this picture out: drag it off the pile" data-tip="Drag to take this picture out" data-media-take {...peelHandlers}>
            <CornerGripGlyph />
          </button>
        )}
        {many && !cropping && (
          <span className="media-stack-count" data-media-count={all.length} aria-label={`${at + 1} of ${all.length} pictures`}>
            {all.length}
          </span>
        )}
        {uploading && <UploadBadge up={uploading} />}
      </div>
    </ObjectFrame>
  );
});

// ---------- a picture's fit, crop and stack (lib/mediaStack.ts; components/media-card.css) ----------

/**
 * Where a picture sits in its frame. Uncropped, it is the <img> at the frame's size with its fit (object-fit);
 * cropped, the crop's box clips the whole picture, placed so the crop fills the frame ("cover") or shows whole in
 * it ("contain"). Boxes are in percent of the frame, so a card shown full screen keeps its crop.
 */
export function Picture({
  frame,
  natural,
  crop,
  fit,
  children,
}: {
  frame: { w: number; h: number };
  natural: { w: number; h: number } | null;
  crop: Crop | undefined;
  fit: Fit | undefined;
  children: (size: CSSProperties, how: string) => ReactNode;
}) {
  if (!crop) return <>{children({ width: frame.w, height: frame.h }, fit === "contain" ? "is-fit-whole" : "")}</>;
  const { clip, image } = placePicture(frame, natural, crop, fit);
  return (
    <div className="media-pic" style={percentOf(clip, frame.w, frame.h)}>
      <div className="media-pic-image" style={percentOf(image, clip.width, clip.height)}>
        {children({ width: "100%", height: "100%" }, "is-cropped")}
      </div>
    </div>
  );
}

const percentOf = (b: Box, w: number, h: number): CSSProperties => ({
  left: `${(b.left / w) * 100}%`,
  top: `${(b.top / h) * 100}%`,
  width: `${(b.width / w) * 100}%`,
  height: `${(b.height / h) * 100}%`,
});

/** a picture's own proportions, read when it loads (kept by address, so a stack turned back is placed at once) */
const naturalSizes = new Map<string, { w: number; h: number }>();
function useNatural(src: string | null) {
  const [, bump] = useState(0);
  return {
    size: src ? (naturalSizes.get(src) ?? null) : null,
    read(img: HTMLImageElement) {
      if (!src || !img.naturalWidth || !img.naturalHeight) return;
      const was = naturalSizes.get(src);
      if (was && Math.abs(was.w / was.h - img.naturalWidth / img.naturalHeight) < 0.001) return;
      naturalSizes.set(src, { w: img.naturalWidth, h: img.naturalHeight });
      bump((n) => n + 1);
    },
  };
}

/**
 * Drawing a crop: the whole picture shows fitted in the frame, the crop is a rectangle over it with a handle on
 * each corner and edge (24 px to press), and what falls outside is shaded. Its middle moves it; a handle pulls
 * that edge or corner while the opposite one holds. A press here is the crop's, never a pick-up of the card.
 */
export function CropEditor({ box, crop, getScale, onChange }: { box: Box; crop: Crop; getScale(): number; onChange(c: Crop): void }) {
  const held = useRef<{ grip: CropGrip; x: number; y: number; from: Crop } | null>(null);
  const down = (grip: CropGrip) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    held.current = { grip, x: e.clientX, y: e.clientY, from: crop };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* synthetic */
    }
  };
  const move = (e: React.PointerEvent) => {
    const h = held.current;
    if (!h) return;
    e.stopPropagation();
    const s = getScale() || 1;
    onChange(dragCrop(h.from, h.grip, (e.clientX - h.x) / s / Math.max(1, box.width), (e.clientY - h.y) / s / Math.max(1, box.height)));
  };
  const up = () => {
    held.current = null;
  };
  const handlers = (grip: CropGrip) => ({ onPointerDown: down(grip), onPointerMove: move, onPointerUp: up, onPointerCancel: up });
  return (
    <div className="media-crop-edit" onPointerDown={(e) => e.stopPropagation()} data-media-crop>
      <div className="media-crop-area" style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
        <div
          className="media-crop-box"
          style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
          {...handlers("move")}
          data-crop-grip="move"
        >
          {CROP_GRIPS.map((g) => (
            <span key={g} className={`media-crop-grip is-${g}`} {...handlers(g)} data-crop-grip={g} aria-hidden />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * A pile at rest (2026-12-09, Josh: "physically stack on top of each other like a card stack, slightly varying the
 * rotation"): the pictures under the one that shows, each drawn as itself at its own small tilt (lib/mediaStack.ts
 * stackTilt), the nearest on top, so their corners show round the top one. Three at most.
 */
export function StackPile({ under, thumb }: { under: number[]; thumb(i: number): ReactNode }) {
  return (
    <span className="media-pile" data-depth={under.length} aria-hidden>
      {[...under].reverse().map((i) => (
        <i key={i} style={{ "--tilt": `${stackTilt(i)}deg` } as CSSProperties} data-pile={i}>
          {thumb(i)}
        </i>
      ))}
    </span>
  );
}

/** a picture of the pile under the top one, or in the hand: small enough to be quick, large enough to read as itself */
function PileFace({ src }: { src: string }) {
  const url = useFileSrc(src, true, { width: 480 });
  return url ? <img src={url} alt="" draggable={false} decoding="async" /> : null;
}

/** a stack at rest: the edges of the pictures under the one that shows (two at most) */
export function StackEdges({ count }: { count: number }) {
  return (
    <span className="media-stack-edges" data-depth={Math.min(2, count - 1)} aria-hidden>
      <i />
      {count > 2 && <i />}
    </span>
  );
}

export interface MediaTrayProps {
  name: string;
  count: number;
  at: number;
  fit: Fit | undefined;
  cropped: boolean;
  cropping: boolean;
  viewer: boolean;
  spread: boolean;
  thumb(i: number): ReactNode;
  onFit(fit: Fit): void;
  onCrop(): void;
  onCropDone(): void;
  onCropCancel(): void;
  onCropReset(): void;
  onStep(delta: number): void;
  onShow(i: number): void;
  onSpread(): void;
  onTakeOut(): void;
}

/**
 * A picture's tray (ObjectFrame `tray`, DESIGN §5 Card chrome 3 and 16): one line of small buttons under its foot,
 * the measure and the buttons of a note's formatting (2026-12-09, Josh: "too large, keep it in the same tightness as
 * notes … the icons are the wrong color as well, try to keep the UI unified"). How the picture fits its frame, crop,
 * and for a stack spread it out (a strip of every picture, under the line) and take this one out; each says what it
 * does on roll-over. Which picture of how many, with the one before and the next, is on the card's bar (StackStep).
 * Drawing a crop, the line is the crop's: Done, Reset, Cancel. A viewer can spread a stack on their own screen.
 */
export function MediaTray(p: MediaTrayProps) {
  const many = p.count > 1;
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  const btn = (act: string, tip: string, glyph: ReactNode, onClick: () => void, more: { on?: boolean; word?: string } = {}) => (
    <button type="button" className={"rich-btn" + (more.word ? " is-word" : "") + (more.on ? " is-on" : "")} aria-label={more.word ? undefined : tip} aria-pressed={more.on === undefined ? undefined : more.on} data-tip={tip} onClick={onClick} data-media-act={act}>
      {glyph}
      {more.word}
    </button>
  );
  if (p.cropping) {
    return (
      <div className="media-bar" role="toolbar" aria-label="Crop" data-media-tray="crop" onPointerDown={stop}>
        <span className="media-bar-word">Crop</span>
        <span className="rich-sep" />
        {btn("crop-done", "Keep this crop (Enter)", <CheckGlyph />, p.onCropDone, { word: "Done" })}
        {btn("crop-reset", "Back to the whole picture", <ResetGlyph />, p.onCropReset, { word: "Reset" })}
        {btn("crop-cancel", "Leave it as it was (Esc)", <CloseGlyph />, p.onCropCancel, { word: "Cancel" })}
      </div>
    );
  }
  return (
    <>
      <div className="media-bar" role="toolbar" aria-label={many ? "The stack" : "The picture"} data-media-tray={many ? "stack" : "image"} onPointerDown={stop}>
        {!p.viewer && (
          <span className="media-bar-group" role="radiogroup" aria-label="How the picture fits its frame">
            {(
              [
                ["cover", "Fill the frame: the edges may be cut", <FillGlyph key="g" />],
                ["contain", "Fit the whole picture in the frame", <FitWholeGlyph key="g" />],
              ] as const
            ).map(([f, tip, glyph]) => {
              const on = (p.fit ?? "cover") === f;
              return (
                <button key={f} type="button" role="radio" aria-checked={on} aria-label={tip} className={"rich-btn" + (on ? " is-on" : "")} data-tip={tip} onClick={() => p.onFit(f)} data-media-fit={f}>
                  {glyph}
                </button>
              );
            })}
          </span>
        )}
        {!p.viewer && <span className="rich-sep" />}
        {!p.viewer && btn("crop", "Crop: drag a frame over the picture, and what's in it fills the card", <CropGlyph />, p.onCrop)}
        {!p.viewer && p.cropped && btn("uncrop", "Uncrop: back to the whole picture", <ResetGlyph />, p.onCropReset)}
        {many && !p.viewer && <span className="rich-sep" />}
        {many && btn("spread", p.spread ? "Gather the strip" : "Spread: every picture in a strip, to jump to one", <SpreadGlyph />, p.onSpread, { on: p.spread })}
        {many && !p.viewer && btn("take-out", "Take this one out: its own card, beside the stack", <TakeOutGlyph />, p.onTakeOut)}
      </div>
      {many && p.spread && (
        <div className="media-tray-strip" role="listbox" aria-label="Every picture in the stack" onPointerDown={stop}>
          {Array.from({ length: p.count }, (_, i) => (
            <button
              key={i}
              type="button"
              role="option"
              aria-selected={i === p.at}
              className={"media-tray-thumb" + (i === p.at ? " is-on" : "")}
              onClick={() => p.onShow(i)}
              aria-label={`Picture ${i + 1}`}
              data-media-thumb={i}
            >
              {p.thumb(i)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Which picture of a stack shows, on the card's bar beside its name (2026-12-09, Josh: "some of that functionality
 * should be at the top of the image"): the one before, n of N, the next. The bar's own small buttons.
 */
export function StackStep({ at, count, onStep }: { at: number; count: number; onStep(delta: number): void }) {
  return (
    <span className="media-step" role="group" aria-label="Pictures in the stack">
      <button type="button" className="icon-btn" onClick={() => onStep(-1)} aria-label="The picture before" data-tip="The picture before (←)" data-media-act="prev">
        <ArrowGlyph left />
      </button>
      <span className="media-step-at" data-media-at={at + 1}>
        {at + 1} of {count}
      </span>
      <button type="button" className="icon-btn" onClick={() => onStep(1)} aria-label="The next picture" data-tip="The next picture (→)" data-media-act="next">
        <ArrowGlyph />
      </button>
    </span>
  );
}

/**
 * While a picture is held, the picture under the pointer that would take it: another picture card in the same
 * section, the pointer on its face (not merely near it, nor on its tray or buttons), nothing else on top. It is
 * lit (`is-stack-target`, media-card.css) and letting go stacks (store stackMedia).
 */
function stackDropFor(id: string): DropOnto {
  let target: { id: string; el: HTMLElement } | null = null;
  const light = (next: { id: string; el: HTMLElement } | null) => {
    if (target?.el === next?.el) return;
    target?.el.classList.remove("is-stack-target");
    next?.el.classList.add("is-stack-target");
    target = next;
  };
  return {
    hover(x, y, self) {
      if (getUi().role === "viewer") {
        light(null);
        return false;
      }
      const st = getState();
      const me = st.media[id];
      // the topmost thing under the pointer that isn't the held card itself
      const top = document.elementsFromPoint(x, y).find((el) => !self.contains(el) && !el.closest(".carry-ghost")) as HTMLElement | undefined;
      const anchor = top?.closest<HTMLElement>("[data-media-id]");
      const face = top?.closest(".frame-body");
      const tid = anchor?.dataset.mediaId;
      const t = tid ? st.media[tid] : undefined;
      const ok = !!(me && t && anchor && face && anchor.contains(face) && tid !== id && t.sectionId === me.sectionId && canStack(me, t));
      light(ok ? { id: tid!, el: anchor! } : null);
      return ok;
    },
    drop() {
      const t = target;
      light(null);
      return !!t && stackMedia(t.id, id);
    },
    clear() {
      light(null);
    },
  };
}

/** a card's file on its way up: a bar along its foot and how far it's got (or that it stopped, and Retry is in the tray) */
function UploadBadge({ up }: { up: CardUpload }) {
  const pct = Math.floor(up.fraction * 100);
  return (
    <div className={"media-upload" + (up.error ? " is-bad" : "")} role="progressbar" aria-label="Uploading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span className="media-upload-label">{up.error ? "Upload stopped · Retry in the tray" : pct >= 100 ? "Saving…" : `Uploading ${pct}%`}</span>
      <span className="media-upload-bar" aria-hidden>
        <i style={{ transform: `scaleX(${up.error ? 1 : up.fraction})` }} />
      </span>
    </div>
  );
}

/**
 * Within a screen of the viewport (images start their levels, videos mount).
 * `enterMs` / `leaveMs`: how long it must stay near before it counts, and far
 * before it stops, so a camera sweeping past doesn't start and drop a video's
 * decoder on the way (that cost a glide a third of its frames).
 */
function useNear(ref: React.RefObject<HTMLElement | null>, on = true, enterMs = 0, leaveMs = 0, rootMargin = "100% 100%") {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        clearTimeout(timer);
        const v = e.isIntersecting;
        const wait = v ? enterMs : leaveMs;
        if (wait) timer = window.setTimeout(() => setNear(v), wait);
        else setNear(v);
      },
      { rootMargin },
    );
    io.observe(el);
    return () => {
      clearTimeout(timer);
      io.disconnect();
    };
  }, [ref, on, enterMs, leaveMs, rootMargin]);
  return near;
}

/** in the view the camera is heading for (lib/viewAhead.ts) */
function useAhead(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  const [ahead, setAhead] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    return watchAhead(el, setAhead);
  }, [ref, on]);
  return ahead;
}

/**
 * Progressive, cached, viewport-prioritized image loading for grid MediaView cards:
 *  - Reads synchronously from L1 on render 1 (zero flash on remount or board switch).
 *  - Fetches tiny w=64 preview in parallel with the drawn-width target tier on cold load.
 *  - Cancels off-screen fetches immediately so visible cards jump to the front.
 *  - Sheds displayed `<img>` down to tiny cached 64/256 tier 2.5 s after leaving the extended
 *    viewport to free GPU VRAM while keeping high tiers cached in L1/L2 for instant restore.
 */
function useProgressiveMedia(src: string | null, name: string, cardW: number, ref: React.RefObject<HTMLElement | null>) {
  const bypass = Boolean(src) && (isLodDisabled() || isSkippableImage(src!, name) || isLocalDataUrl(src!));
  const watching = Boolean(src) && !bypass;
  // near: within a screen of the view now, or in the view the camera is heading for (lib/viewAhead.ts), so a zoom
  // out starts the cards it is about to show as it begins, not as they arrive
  const nearNow = useNear(ref, watching, 0, 0, "100% 100%");
  const ahead = useAhead(ref, watching);
  const near = nearNow || ahead;
  const visible = useNear(ref, watching, 0, 0, "0px");
  const [shed, setShed] = useState(false);
  const [level, setLevel] = useState<number>(LOD_WIDTHS[0]);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  // Off-screen GPU VRAM shedding after 2.5 s grace period; immediately restored when panning back near
  useEffect(() => {
    if (!src || bypass) return;
    if (near) {
      setShed(false);
      return;
    }
    const t = window.setTimeout(() => setShed(true), VRAM_SHED_MS);
    return () => clearTimeout(t);
  }, [src, bypass, near]);

  // Track drawn width in device pixels with nextLevel hysteresis and calm camera debounce
  useEffect(() => {
    const el = ref.current;
    if (!el || !src || bypass) return;
    const section = el.closest(".section-content") ? (el.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId ?? null) : null;
    let timer = 0;
    let lastUp = 0;
    let cur = LOD_WIDTHS[0];
    // a zoom in loads the level for where it lands (the goal's scale), as it starts; a zoom out keeps the level it
    // has until the camera is calm, so pictures never swap down mid-gesture (each swap is a decode and a new texture)
    const want = () => nextLevel(cur, cardW * drawnScale(aheadScale(), section) * (window.devicePixelRatio || 1));
    const apply = () => {
      const w = want();
      if (w < cur && !cameraCalm()) {
        timer = window.setTimeout(apply, CALM_MS);
        return;
      }
      cur = w;
      lastUp = performance.now();
      setLevel(cur);
    };
    cur = want();
    setLevel(cur);
    const off = onCamera(() => {
      const w = want();
      if (w === cur) return;
      clearTimeout(timer);
      // up: at most one step per 120 ms while the zoom goes on; down: once the camera is calm
      if (w > cur) timer = window.setTimeout(apply, Math.max(0, 120 - (performance.now() - lastUp)));
      else timer = window.setTimeout(apply, CALM_MS);
    });
    const offFit = section ? subscribe(() => want() !== cur && apply()) : () => {};
    return () => {
      clearTimeout(timer);
      off();
      offFit();
    };
  }, [src, cardW, ref, bypass]);

  const targetTier = levelToTier(level);
  const minWidth = targetTier === "orig" ? Infinity : targetTier;

  // Synchronous L1 hit on render 1 (zero flash on remount or pan-back from shed state!)
  const syncEntry = src && !bypass ? peekCachedImage(src, minWidth) : null;
  const [active, setActive] = useState<{ forSrc: string; entry: CachedImageEntry } | null>(() =>
    src && syncEntry ? { forSrc: src, entry: syncEntry } : null,
  );

  useEffect(() => {
    setFallbackFailed(false);
  }, [src]);

  // Load/upgrade target tier when near viewport; pin active L1 entry; cancel on pan-away
  useEffect(() => {
    if (!src || bypass) return;
    let alive = true;
    const ctrl = new AbortController();
    let releasePin: (() => void) | null = null;

    const pinOnly = (entry: CachedImageEntry) => {
      releasePin?.();
      releasePin = retainCachedImage(entry.key);
    };

    const pinAndShow = (entry: CachedImageEntry) => {
      pinOnly(entry);
      setActive({ forSrc: src, entry });
    };

    // If shed off-screen, pin only the tiny shed tier (never overwrite `active` and keep high tier cached in L1/L2)
    if (shed) {
      const full = peekCachedImage(src, minWidth);
      const shedEntry = full ? peekShedImage(src, full.tier) ?? full : null;
      if (shedEntry) pinOnly(shedEntry);
      return () => {
        alive = false;
        ctrl.abort();
        releasePin?.();
      };
    }

    // Pin synchronous L1 hit right away (zero re-fetch when panning back from shed state!)
    const hit = peekCachedImage(src, minWidth);
    if (hit) {
      pinAndShow(hit);
      const alreadyGood =
        targetTier === "orig"
          ? hit.tier === "orig"
          : hit.tier === "orig" ||
            hit.tier >= targetTier ||
            (hit.natural !== null && hit.natural[0] > 0 && hit.natural[0] <= hit.tier);
      if (alreadyGood) {
        return () => {
          alive = false;
          ctrl.abort();
          releasePin?.();
        };
      }
    }

    if (!near) {
      return () => {
        alive = false;
        ctrl.abort();
        releasePin?.();
      };
    }

    void loadProgressiveImage(src, targetTier, {
      name,
      priority: visible ? 0 : 1,
      distance: viewportDistance(ref.current),
      preview: true,
      signal: ctrl.signal,
      onStage: (entry) => {
        if (!alive) return;
        pinAndShow(entry);
      },
    }).then((res) => {
      if (!alive || ctrl.signal.aborted) return;
      if (!res && !hit) {
        // External image without CORS or server error: let <img> load original directly
        setFallbackFailed(true);
      }
    });

    return () => {
      alive = false;
      ctrl.abort();
      releasePin?.();
    };
  }, [src, name, bypass, near, visible, shed, targetTier, minWidth, ref]);

  // Prefer the authoritative synchronous L1 hit when available so shed -> restore paints sharp on frame 1
  const baseEntry = syncEntry ?? (active && active.forSrc === src ? active.entry : null);
  const displayEntry =
    src && !bypass && shed && baseEntry ? (peekShedImage(src, baseEntry.tier) ?? baseEntry) : baseEntry;

  // A 64 px copy is a blurred stand-in only while a cold picture waits for its first real level. Drawn small (its
  // level is 64) or shed off screen, it is the picture: blurring it then was the flicker of a zoom out, and
  // focusing it again the flicker of the zoom back in
  const seenSharp = useRef(false);
  if (displayEntry && (displayEntry.tier !== 64 || targetTier === 64)) seenSharp.current = true;
  const isPreview = displayEntry?.tier === 64 && targetTier !== 64 && !shed && !seenSharp.current;

  return {
    url: displayEntry?.url,
    isPreview,
    instantSharp: Boolean(syncEntry && syncEntry.tier !== 64),
    alpha: baseEntry?.alpha ?? syncEntry?.alpha ?? null,
    fallbackOriginal: bypass || fallbackFailed,
  };
}

/**
 * Show a new picture only once it has decoded, so a level swap never blanks
 * the card: the one before stays until the next is ready.
 */
function useDecoded(url: string | undefined) {
  const [shown, setShown] = useState(url);
  useEffect(() => {
    if (!url || url === shown) return;
    if (!shown) {
      setShown(url);
      return;
    }
    let alive = true;
    const img = new Image();
    img.src = url;
    img
      .decode()
      .catch(() => {})
      .then(() => alive && setShown(url));
    return () => {
      alive = false;
    };
  }, [url, shown]);
  return shown;
}

/** the room is dark */
function useNight() {
  const [night, set] = useState(isNight);
  useEffect(() => {
    const off = onNight(set);
    return () => {
      off();
    };
  }, []);
  return night;
}

/**
 * Whether an image has see-through pixels (read once per file, from a 48 px
 * sample). Only formats that can be clear are read; an SVG is assumed clear.
 */
const alphaCache = new Map<string, Promise<boolean>>();
const CAN_BE_CLEAR = /\.(png|gif|webp|avif|svg)(\?|#|$)/i;
function useHasAlpha(src: string | null, name: string): boolean {
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!src || !(CAN_BE_CLEAR.test(name) || CAN_BE_CLEAR.test(src) || src.startsWith("blob:") || src.startsWith("data:image/png"))) return;
    let alive = true;
    let p = alphaCache.get(src);
    if (!p) {
      p = readAlpha(src, name).catch(() => false);
      alphaCache.set(src, p);
    }
    void p.then((v) => alive && setClear(v));
    return () => {
      alive = false;
    };
  }, [src, name]);
  return clear;
}
async function readAlpha(src: string, name: string): Promise<boolean> {
  const res = src.startsWith("/files/") ? await fetchFile(src) : await fetch(src);
  if (!res.ok) return false;
  const blob = await res.blob();
  if (blob.type.includes("svg") || /\.svg$/i.test(name)) return true;
  const bmp = await createImageBitmap(blob);
  const n = 48;
  const c = new OffscreenCanvas(n, n);
  const ctx = c.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(bmp, 0, 0, n, n);
  bmp.close();
  const d = ctx.getImageData(0, 0, n, n).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

function InvertGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" stroke="none" />
    </svg>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const CropGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <path d="M4.5 1.5v10h10M1.5 4.5h10v10" {...stroke} />
  </svg>
);
const ResetGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <path d="M3 8a5 5 0 1 0 1.6-3.7M3 2.5v2.5h2.5" {...stroke} />
  </svg>
);
const CheckGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <path d="M3 8.5 6.5 12 13 4.5" {...stroke} />
  </svg>
);
const CloseGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <path d="M4 4l8 8M12 4l-8 8" {...stroke} />
  </svg>
);
const SpreadGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <rect x="1.5" y="4.5" width="3.5" height="7" rx="1" {...stroke} />
    <rect x="6.25" y="4.5" width="3.5" height="7" rx="1" {...stroke} />
    <rect x="11" y="4.5" width="3.5" height="7" rx="1" {...stroke} />
  </svg>
);
const TakeOutGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <rect x="1.5" y="4.5" width="8" height="8" rx="1.25" {...stroke} />
    <path d="M8 2.5h4.5a1 1 0 0 1 1 1V8M11 6l3.5-3.5" {...stroke} />
  </svg>
);
/** a corner's grip: two short strokes along the corner, as a page's dog-ear is picked up */
const CornerGripGlyph = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
    <path d="M3.5 1.5h5v5M6 1.5l2.5 2.5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const FlipGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <rect x="2" y="5" width="8.5" height="8.5" rx="1.25" {...stroke} />
    <path d="M5.5 2.5h6.5a1.5 1.5 0 0 1 1.5 1.5v6.5M11.25 8.5l2.25 2.25 2-2.25" {...stroke} />
  </svg>
);
const MoreDots = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <circle cx="3.5" cy="8" r="1.25" fill="currentColor" />
    <circle cx="8" cy="8" r="1.25" fill="currentColor" />
    <circle cx="12.5" cy="8" r="1.25" fill="currentColor" />
  </svg>
);
const FillGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <rect x="2" y="3.5" width="12" height="9" rx="1.25" {...stroke} />
    <path d="M2 10.5 5.5 7.5l3 2.5 2-1.5 3.5 2.5" {...stroke} />
  </svg>
);
const FitWholeGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
    <rect x="1.5" y="2.5" width="13" height="11" rx="1.25" {...stroke} />
    <rect x="5" y="5" width="6" height="6" rx="0.75" {...stroke} />
  </svg>
);
const ArrowGlyph = ({ left }: { left?: boolean }) => (
  <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden>
    <path d={left ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} {...stroke} strokeWidth={1.75} />
  </svg>
);

function SoundGlyph({ off }: { off?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 6h2.5l3.5-3v10l-3.5-3h-2.5z" />
      {off ? <path d="M11 6l3.5 4M14.5 6L11 10" /> : <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6 6 0 0 1 0 9" />}
    </svg>
  );
}
