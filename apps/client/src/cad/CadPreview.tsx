/**
 * A CAD file's card shows the part, not a glyph. At rest it is a still (a board of CAD cards holds no WebGL context);
 * the first thing done to it (a drag, the gizmo, a cut, the pen) wakes the one live view on the page (stage.ts), and
 * it goes back to a still a moment after the last, so one card at most is ever live.
 *
 * A drag turns the part; with Shift, or the middle button, it slides it. In use (⌘/Ctrl-click, or full screen) the wheel
 * brings it closer. On a grid card the axis gizmo stands in its corner while the card is picked or pointed
 * at, the bottom row (panels/FileTray.tsx, cad/CadTools.tsx) cuts it and draws on it, and what people drew is on
 * the still too. Where it is shown elsewhere (a message, a replay) it only turns.
 *
 * The view is this device's (view.ts); the notes are the board's (notes.ts).
 */

import { Loading } from "../components/Loading";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isNight, onLook } from "@foundation/ui";
import type { CadNote } from "@foundation/protocol";
import { inClay, loadModel, type Model } from "./model";
import type { CadPaper } from "./CadPaper";
import { facingShare, stage, type Picked, type Stage, type StageView } from "./stage";
import { lengthText, sizeText, usualUp, type CadFacts, type CadLook } from "./look";
import { ballOf, eyeOf, frameWidth, lookFrom, project, type AxisEnd, type Vec3 } from "./camera";
import { FLOWFORM } from "../backend/line";
import { cadHand, cadView, glideTo, gliding, moveCam, onCadView, setCadHand, stopGlide, useCadHand, useCadView } from "./view";
import { assemblyOf, grown } from "./assembly";
import { CadLabels, CadPartChip, CadPartsList, type SeenPart } from "./CadParts";
import { CadTitle } from "./CadTitle";
import { litOf, useCadRules } from "./rules";
import { onShutter, takePicture, type Shot } from "./picture";
import { cadNotes, dropCadNote, putCadNote, reviseCadNote, useCadNotes, useCanDraw } from "./notes";
import { keptStroke, nearLine, rounded } from "./stroke";
import { CadGizmo } from "./CadGizmo";
import { CadDetails, CadSpecSheet } from "./CadTools";
import { CadNoteBar, CadVoicePlay, type NoteActs } from "./CadNoteBar";
import { between3, middleOf, pinOf, says, shifted, toward } from "./move";
import { toast } from "../state/ui";
import { fetchFile } from "../lib/api";
import { setActiveObject, uid, type PanelMeta } from "../state/store";
import { fileOf } from "../panels/fileCard";
import { inUse } from "../lib/cardUse";
import { useFullscreenCard } from "../components/Fullscreen";
import "./cad.css";

/** the one card that is live now: how to put it to rest */
let liveOwner: (() => void) | null = null;
/** how long after the last thing done to it a live view goes back to a still */
const REST_MS = 900;
const NONE: CadNote[] = [];
const UNSEEN: SeenPart[] = [];
/** how fast it turns by itself: once round in 24 s */
const TURN = (2 * Math.PI) / 24;
/** how often what shows is read again while it turns (ms), and how finely (pixels across) */
const SEE_MS = 180;
const SEE_PX = 240;
/** a picture of it, across (drawn at twice that) */
const SHOT_PX = 1280;
let nth = 0;

/** the parts of each card that is drawn here, for a picture of it */
const drawnModels = new Map<string, Model>();
/** make a picture of a card's model as it is looked at now, beside it (picture.ts); null when it isn't drawn here */
export async function takeCadPicture(card: string, title: string) {
  const m = drawnModels.get(card);
  return m ? takePicture(card, title, assemblyOf(m)) : null;
}

/** words being written at a point: where on the frame, and where on the part */
type Field = { x: number; y: number; at: Picked };

export function CadPreview({
  url,
  name,
  look = "cad",
  paper = "grey",
  onFacts,
  panel,
  model: given,
  dock,
  clay,
}: {
  url: string;
  name: string;
  look?: CadLook;
  paper?: CadPaper;
  onFacts?(f: CadFacts): void;
  /** the grid card it is on: it gets the gizmo, the cut and the pen */
  panel?: PanelMeta;
  /** a part made here, in place of a file (#/design) */
  model?: Model;
  /** In full screen the same tools sit below the viewer. */
  dock?: ReactNode;
  /** the shape alone: the file's vertex colours are something else (art.ts, ART_BOOKS) */
  clay?: boolean;
}) {
  const card = panel?.id;
  const own = useRef("");
  const id = card ?? (own.current ||= `loose-${++nth}`);
  const full = useFullscreenCard() === card && !!card;
  const fullRef = useRef(full);
  fullRef.current = full;
  const lookRef = useRef(look);
  lookRef.current = look;
  const paperRef = useRef(paper);
  paperRef.current = paper;
  const box = useRef<HTMLDivElement>(null);
  const pins = useRef<HTMLDivElement>(null);
  const [model, setModel] = useState<Model | null>(given ?? null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const [still, setStill] = useState<string | null>(null);
  const [info, setInfo] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [field, setField] = useState<Field | null>(null);
  const view = useRef<Stage | null>(null);
  const held = useRef(false);
  /** the size the still was drawn at */
  const drawn = useRef({ w: 0, h: 0 });

  const chosenUp = useCadView(id, "up");
  const notesOff = useCadView(id, "notesOff");
  const hand = useCadHand(id);
  const notes = useCadNotes(id);
  const canDraw = useCanDraw(id) && !!card;
  const editingNotes = canDraw && hand.open === "note";
  const measuring = !!card && hand.open === "measure";
  const tool = editingNotes ? hand.tool : measuring ? "measure" : "turn";
  useEffect(() => {
    if (!card || !model) return;
    drawnModels.set(card, model);
    return () => void (drawnModels.get(card) === model && drawnModels.delete(card));
  }, [card, model]);
  const assembly = useMemo(() => (model ? assemblyOf(model) : null), [model]);
  const many = !FLOWFORM && !!card && !!assembly && assembly.parts.length > 1;
  const rules = useCadRules(id);
  const showRules = useCadView(id, "rules") && !!rules;
  const labels = useCadView(id, "labels") && many && !editingNotes && !measuring;
  const tones = useMemo(() => {
    if (!rules || !assembly || !showRules) return null;
    return new Map(assembly.parts.flatMap((p) => { const l = litOf(p, rules.lit); return l ? [[p.key, l.tone] as const] : []; }));
  }, [rules, assembly, showRules]);
  const tonesRef = useRef(tones);
  tonesRef.current = tones;
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const part = (many && assembly!.parts.find((p) => p.key === hand.part)) || null;
  const [seenParts, setSeenParts] = useState<SeenPart[]>(UNSEEN);
  /** where its own motion is, in seconds */
  const moment = useRef(0);
  const said = useMemo(() => (notesOff ? NONE : notes.filter(says)), [notes, notesOff]);
  const picked = editingNotes && !notesOff ? (notes.find((n) => n.id === hand.picked) ?? null) : null;
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  /** a note being dragged: drawn moved by this much until it is let go */
  const moving = useRef<{ id: string; by: Vec3 } | null>(null);
  /** the notes as drawn now: one being dragged where the pointer has it */
  const notesNow = () => {
    const list = cadNotes(id);
    const mv = moving.current;
    return mv ? list.map((n) => (n.id === mv.id ? shifted(n, mv.by) : n)) : list;
  };

  /** the box's own size, not as drawn: a card on a zoomed-out grid still gets a still sharp enough to zoom in on */
  const boxSize = () => {
    const el = box.current;
    return { w: Math.max(160, el?.offsetWidth ?? 0), h: Math.max(120, el?.offsetHeight ?? 0) };
  };
  const aspect = () => {
    const { w, h } = boxSize();
    return w / h;
  };
  /** the model's box and ball as the view frames them: bigger while its parts are apart */
  const boxNow = (m: Model) => grown(m.box, assemblyOf(m).spread, cadView(id).apart);
  const ballNow = (m: Model) => ballOf(boxNow(m));
  const upOf = (m: Model): AxisEnd => cadView(id).up ?? usualUp(m.units);
  const seen = (m: Model): StageView => {
    const v = cadView(id);
    const dark = paperRef.current === "grey" ? isNight() : paperRef.current === "blue";
    const h = cadHand(id);
    const playing = h.motion === "play" && !!m.clips;
    // what is drawn on the model is drawn on it whole: pulled apart or moving, the notes wait
    const whole = v.apart < 0.01 && !playing;
    return {
      look: lookRef.current, dark, cam: v.cam, up: upOf(m), cut: v.cut, notes: v.notesOff || !whole ? NONE : notesNow(), picked: pickedRef.current?.id ?? null,
      apart: v.apart, hidden: v.hidden, part: h.part, only: h.only, tones: tonesRef.current, seconds: playing ? moment.current : null, rule: h.rule,
    };
  };

  // ---------- at rest, and awake ----------

  /** read again which parts show, and where, for the labels: now, or a little later while it moves */
  const seeing = useRef(0);
  const readParts = (s: Stage) => setSeenParts(s.see(SEE_PX).map(({ key, at, share }) => ({ key, at, share })));
  const readSoon = () => {
    if (!labelsRef.current || seeing.current) return;
    seeing.current = window.setTimeout(() => {
      seeing.current = 0;
      if (view.current && labelsRef.current) readParts(view.current);
    }, SEE_MS);
  };
  useEffect(() => () => window.clearTimeout(seeing.current), []);

  /** draw the part once into a still (a WebGL context for a moment, then none) */
  const render = () => {
    const m = modelRef.current;
    if (!m || view.current) return;
    const { w, h } = boxSize();
    const v = stage(m, w, h, seen(m));
    setStill(v.still());
    if (labelsRef.current) readParts(v);
    v.dispose();
    drawn.current = { w, h };
  };

  const timer = useRef(0);
  const restSoon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (held.current || fullRef.current || cadHand(id).motion || gliding(id) || box.current?.matches(":hover")) restSoon();
      else rest();
    }, REST_MS);
  };
  const rest = () => {
    const v = view.current;
    if (!v) return;
    window.clearTimeout(timer.current);
    view.current = null;
    if (liveOwner === rest) liveOwner = null;
    // another card is live now: this one stands still where it was
    if (cadHand(id).motion) setCadHand(id, { motion: null });
    const src = v.still();
    drawn.current = boxSize();
    setStill(src);
    // the context goes now; its canvas keeps no picture, so the still shows first
    setLive(false);
    v.dispose();
    v.canvas.remove();
  };
  const wake = (): Stage | null => {
    const m = modelRef.current;
    if (!m || !box.current) return null;
    if (!view.current) {
      liveOwner?.();
      liveOwner = rest;
      const { w, h } = boxSize();
      const v = stage(m, w, h, seen(m));
      v.canvas.className = "cad-live";
      box.current.prepend(v.canvas);
      view.current = v;
      setLive(true);
    }
    restSoon();
    return view.current;
  };

  /** draw what there is now: the live view if there is one, else a still */
  const redraw = () => {
    const m = modelRef.current;
    if (view.current && m) {
      view.current.show(seen(m));
      if (labelsRef.current) readParts(view.current);
    } else render();
    placePins();
  };

  // the view changed (a drag, the gizmo, the cut): one frame drawn for however many changes
  useEffect(() => {
    let raf = 0;
    const off = onCadView(id, () => {
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        const m = modelRef.current;
        if (!m) return;
        wake()?.show(seen(m));
        readSoon();
        placePins();
      });
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // another look, another note, day or night: the same view, drawn again
  useEffect(() => {
    if (model) redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look, paper, notes, model, picked?.id, labels, tones, hand.part, hand.only, hand.rule]);

  // it turns by itself, or plays the motion its file carries, from a press until the next one (or a hand on it, or it
  // leaves the screen). Asked for less motion, a press turns it a quarter instead
  const motion = card ? hand.motion : null;
  useEffect(() => {
    const m = modelRef.current;
    if (!motion || !m) return;
    if (motion === "turn" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      moveCam(id, { yaw: cadView(id).cam.yaw + Math.PI / 2 });
      setCadHand(id, { motion: null });
      return;
    }
    const long = Math.max(0.1, ...(m.clips ?? []).map((c) => c.duration));
    let raf = 0;
    let was = performance.now();
    const on = new IntersectionObserver(([e]) => !e.isIntersecting && setCadHand(id, { motion: null }));
    if (box.current) on.observe(box.current);
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const dt = Math.min(0.1, (now - was) / 1000);
      was = now;
      if (held.current) return;
      if (motion === "turn") return moveCam(id, { yaw: cadView(id).cam.yaw + dt * TURN });
      moment.current = (moment.current + dt) % long;
      wake()?.show(seen(m));
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      on.disconnect();
      if (motion === "play" && view.current) view.current.show(seen(m));
      restSoon();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, id]);

  // a picture of it as it is looked at now, larger than the card, with the parts that show in it
  useEffect(() => {
    if (!card) return;
    return onShutter(card, async (): Promise<Shot | null> => {
      const s = wake();
      const el = box.current;
      const m = modelRef.current;
      if (!s || !el || !m) return null;
      const { w, h } = boxSize();
      const tall = Math.round((SHOT_PX * h) / w);
      const sheet = document.createElement("canvas");
      let found: Shot["seen"] = [];
      try {
        // in the part's own colours: what the rules say is laid over the picture when it is looked at, and follows them
        s.show({ ...seen(m), tones: null, part: null });
        s.resize(SHOT_PX, tall);
        found = s.see(SHOT_PX / 2);
        sheet.width = s.canvas.width;
        sheet.height = s.canvas.height;
        const g = sheet.getContext("2d")!;
        g.fillStyle = getComputedStyle(el.closest("[data-cad-paper]") ?? el).getPropertyValue("--cad-paper").trim() || getComputedStyle(el).backgroundColor;
        g.fillRect(0, 0, sheet.width, sheet.height);
        g.drawImage(s.canvas, 0, 0);
      } finally {
        s.resize(w, h);
        s.show(seen(m));
        placePins();
      }
      const png = await new Promise<Blob | null>((ok) => sheet.toBlob(ok, "image/png"));
      return png && { png, w: SHOT_PX, h: tall, seen: found };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);
  useEffect(() => {
    let t = 0;
    const off = onLook(() => {
      window.clearTimeout(t);
      t = window.setTimeout(redraw, 60);
    });
    return () => {
      off();
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the card grew or shrank: a live view at once, a still once it rests (a resize, the card filling its section)
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let t = 0;
    const ro = new ResizeObserver(() => {
      const { w, h } = boxSize();
      view.current?.resize(w, h);
      placePins();
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const d = drawn.current;
        if (d.w && (Math.abs(w - d.w) / d.w > 0.05 || Math.abs(h - d.h) / d.h > 0.05)) render();
      }, 300);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** let the live view go, its picture with it (the part is another one now, or the card is gone) */
  const drop = () => {
    window.clearTimeout(timer.current);
    const v = view.current;
    if (!v) return;
    view.current = null;
    liveOwner = null;
    v.dispose();
    v.canvas.remove();
    setLive(false);
  };
  const dropRef = useRef(drop);
  dropRef.current = drop;
  useEffect(() => () => dropRef.current(), []);

  useEffect(() => {
    let alive = true;
    const take = (m: Model) => {
      dropRef.current();
      setErr(null);
      setModel(m);
      const facts: CadFacts = { size: { x: m.size.x, y: m.size.y, z: m.size.z }, units: m.units, triangles: m.triangles, parts: assemblyOf(m).parts.length, moves: !!m.clips };
      if (onFacts) onFacts(facts);
      else setInfo(`${sizeText(facts)} · ${m.triangles.toLocaleString()} triangles`);
    };
    if (given) take(given);
    else
      void (async () => {
        try {
          const bytes = new Uint8Array(await (await fetchFile(url)).arrayBuffer());
          const m = await loadModel(name, bytes);
          if (alive) take(clay ? inClay(m) : m);
        } catch (e) {
          if (alive) setErr((e as Error).message);
        }
      })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, name, given]);

  // ---------- words pinned to the part ----------

  /** each label where its point is on the frame now, pushed down off the one above it */
  const placePins = () => {
    const el = pins.current;
    const m = modelRef.current;
    if (!el || !m) return;
    const { w, h } = boxSize();
    const { cam } = cadView(id);
    const up = upOf(m);
    const eye = eyeOf(cam, up);
    const ball = ballNow(m);
    // the length being read, at the middle of its line
    const length = box.current?.querySelector<HTMLElement>("[data-cad-length]");
    const [from, to] = cadHand(id).rule;
    if (length && from) {
      const q = project(cam, up, ball, w / h, to ? [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2] : from);
      length.style.transform = `translate(${(q.x * w).toFixed(1)}px, ${(q.y * h).toFixed(1)}px)`;
    }
    for (const dot of box.current?.querySelectorAll<HTMLElement>("[data-cad-point]") ?? []) {
      const p = cadHand(id).rule[Number(dot.dataset.cadPoint)];
      if (!p) continue;
      const q = project(cam, up, ball, w / h, p);
      dot.style.transform = `translate(${(q.x * w).toFixed(1)}px, ${(q.y * h).toFixed(1)}px)`;
    }
    const byId = new Map(notesNow().map((n) => [n.id, n]));
    // the picked note's bar, over its top (what it says hangs at its end, below), kept inside the frame
    const bar = box.current?.querySelector<HTMLElement>("[data-cad-note-bar]");
    const pn = bar && byId.get(bar.dataset.cadNoteBar ?? "");
    if (bar && pn) {
      const q = project(cam, up, ball, w / h, middleOf(pn));
      let top = Infinity, bottom = -Infinity;
      for (let i = 0; i < pn.points.length; i += 3) {
        const s = project(cam, up, ball, w / h, [pn.points[i], pn.points[i + 1], pn.points[i + 2]]);
        top = Math.min(top, s.y * h);
        bottom = Math.max(bottom, s.y * h);
      }
      const bw = bar.offsetWidth, bh = bar.offsetHeight;
      const x = Math.min(w - bw - 6, Math.max(6, q.x * w - bw / 2));
      const above = top - 14 - bh;
      const y = above >= 6 ? above : Math.min(h - bh - 6, bottom + 14);
      bar.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    const at = ([...el.children] as HTMLElement[]).flatMap((pin) => {
      const n = byId.get(pin.dataset.cadPin ?? "");
      if (!n) return [];
      const p = project(cam, up, ball, w / h, pinOf(n));
      const front = n.from[0] * eye[0] + n.from[1] * eye[1] + n.from[2] * eye[2];
      const share = n.on === "view" ? facingShare(n.from, eye) : front < -0.05 ? 0.35 : 1;
      const gone = p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || share < 0.05;
      pin.style.visibility = gone ? "hidden" : "";
      pin.style.opacity = String(share);
      return gone ? [] : [{ pin, x: p.x * w, y: p.y * h }];
    });
    at.sort((a, b) => a.y - b.y);
    const floor = { left: -Infinity, right: -Infinity };
    // the gizmo's corner, while it shows: a label that would run under it goes below it
    const g = box.current?.querySelector<HTMLElement>(".cad-gizmo");
    const corner = g && g.offsetWidth ? { left: g.offsetLeft - 6, bottom: g.offsetTop + g.offsetHeight + 4 } : null;
    for (const { pin, x, y } of at) {
      const side = x > w * 0.58 ? "left" : "right";
      pin.classList.toggle("is-left", side === "left");
      pin.style.setProperty("--room", `${Math.max(60, (side === "left" ? x : w - x) - 26).toFixed(0)}px`);
      const tall = (pin.lastElementChild as HTMLElement).offsetHeight || 22;
      const wide = (pin.lastElementChild as HTMLElement).offsetWidth || 120;
      const reach = side === "left" ? x - 12 : x + 12 + wide;
      let top = Math.max(4, y - tall / 2, floor[side] + 4);
      if (corner && top < corner.bottom && reach > corner.left) top = corner.bottom;
      top = Math.min(h - tall - 4, top);
      floor[side] = top + tall;
      pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      pin.style.setProperty("--drop", `${(top + tall / 2 - y).toFixed(1)}px`);
    }
  };
  useLayoutEffect(() => {
    placePins();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said, model, chosenUp, picked, hand.rule]);

  // ---------- the pointer ----------

  const frameAt = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  /** take off the note nearest the eraser, if one is under it */
  const eraseAt = (p: { x: number; y: number }) => {
    const n = nearNote(p);
    if (n) dropCadNote(id, n.id);
  };
  /** the note drawn nearest the pointer (within 9 px on the frame), or none */
  const nearNote = (p: { x: number; y: number }): CadNote | null => {
    const m = modelRef.current;
    if (!m) return null;
    const { w, h } = boxSize();
    const { cam } = cadView(id);
    const up = upOf(m);
    const eye = eyeOf(cam, up);
    let best: { n: CadNote; d: number } | null = null;
    for (const n of cadNotes(id)) {
      if (n.on === "view" && facingShare(n.from, eye) < 0.1) continue;
      const line: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < n.points.length; i += 3) {
        const q = project(cam, up, ballNow(m), w / h, [n.points[i], n.points[i + 1], n.points[i + 2]]);
        line.push({ x: q.x * w, y: q.y * h });
      }
      const d = nearLine(p.x * w, p.y * h, line);
      if (d < 9 && (!best || d < best.d)) best = { n, d };
    }
    return best?.n ?? null;
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest(".cad-over")) return;
    const m = modelRef.current;
    if (!m || (e.button !== 0 && e.button !== 1)) return;
    e.stopPropagation(); // turning the part, not dragging the card
    // the press that picks the card only picks the card
    const inHand = !!card && !!box.current?.closest(".ctx-active, .is-full");
    if (card) setActiveObject(card);
    // words being written are kept by the press that leaves them
    if (field) return;
    const doing = e.button === 1 || e.shiftKey ? "slide" : tool;
    stopGlide(id);
    const s = wake();
    if (!s) return;
    const start = frameAt(e);
    if (doing === "text") {
      e.preventDefault(); // the field takes the focus, and keeps it
      setField({ ...start, at: s.pick(start.x, start.y) });
      return;
    }
    // Move: a note under the pointer is picked, and a drag carries it across the screen at its own depth
    const grabbed = doing === "move" ? nearNote(start) : null;
    if (doing === "move") setCadHand(id, { picked: grabbed?.id ?? null });
    const carry = grabbed ? { note: grabbed, at: s.across(middleOf(grabbed)) } : null;
    const from = carry?.at(start.x, start.y) ?? null;
    held.current = true;
    const began = { x: e.clientX, y: e.clientY };
    let dragged = false;
    let last = { x: e.clientX, y: e.clientY };
    const first = doing === "pen" ? s.pick(start.x, start.y) : null;
    const line: number[] = first ? [...first.at] : [];
    let depth = first?.depth ?? 0;
    if (doing === "erase") eraseAt(start);

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - last.x;
      const dy = ev.clientY - last.y;
      // a press that trembles is still a press
      if (!dragged && Math.hypot(ev.clientX - began.x, ev.clientY - began.y) < 3) return;
      dragged = true;
      last = { x: ev.clientX, y: ev.clientY };
      if (doing === "erase") return eraseAt(frameAt(ev));
      if (carry && from) {
        const p = frameAt(ev);
        const to = carry.at(p.x, p.y);
        if (to) moving.current = { id: carry.note.id, by: between3(from, to) };
        s.show(seen(m));
        placePins();
        return;
      }
      if (first) {
        const each = ev.getCoalescedEvents?.() ?? [];
        for (const c of each.length ? each : [ev]) {
          const p = frameAt(c);
          const at = s.pick(p.x, p.y, depth, first.on === "view");
          if (first.on === "surface") depth = at.depth;
          line.push(...at.at);
        }
        s.wet(line, cadHand(id).ink, first.on);
        return;
      }
      const { cam } = cadView(id);
      if (doing === "slide") {
        const r = box.current!.getBoundingClientRect();
        const per = frameWidth(cam, r.width / r.height) / r.width;
        return moveCam(id, { panX: cam.panX - dx * per, panY: cam.panY + dy * per });
      }
      moveCam(id, { yaw: cam.yaw + dx * 0.01, pitch: cam.pitch + dy * 0.01 });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      held.current = false;
      const mv = moving.current;
      moving.current = null;
      if (!dragged && ev.type === "pointerup" && inHand && e.button === 0) {
        if (doing === "measure") {
          const p = s.pick(start.x, start.y);
          const { rule } = cadHand(id);
          if (p.on === "surface") setCadHand(id, { rule: rule.length === 1 ? [rule[0], p.exact] : [p.exact] });
        } else if (doing === "turn" && !FLOWFORM && assemblyOf(m).parts.length > 1) {
          const hit = s.partAt(start.x, start.y)?.key ?? null;
          setCadHand(id, { part: hit === cadHand(id).part ? null : hit, ...(cadHand(id).only && hit !== cadHand(id).only ? { only: null } : {}) });
        }
      }
      if (carry && mv && Math.hypot(...mv.by) > m.ball.radius * 1e-4 && ev.type === "pointerup") reviseCadNote(id, { ...carry.note, points: rounded(shifted(carry.note, mv.by).points, m.ball.radius) });
      else if (carry) s.show(seen(m));
      if (first) {
        s.wet(null);
        const points = keptStroke(line, m.ball.radius);
        if (ev.type === "pointerup" && points.length >= 6) putCadNote(id, { id: uid("cn"), kind: "ink", on: first.on, ink: cadHand(id).ink, points, from: eyeOf(cadView(id).cam, upOf(m)) });
      }
      // the still under the live view keeps up with it: a carried card, or a copy of the page, shows the part as it is
      requestAnimationFrame(() => view.current === s && setStill(s.still()));
      restSoon();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // in use or full screen, the wheel is the part's: closer, and further (the grid keeps it otherwise, lib/cardUse.ts)
  useEffect(() => {
    const el = box.current;
    if (!el || !card) return;
    const wheel = (e: WheelEvent) => {
      if (!fullRef.current && !inUse(e.target)) return;
      e.preventDefault();
      stopGlide(id);
      moveCam(id, { zoom: cadView(id).cam.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 16 : 1) * 0.0015) });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [card, id]);

  // Esc lets the picked note go, and then puts the pen down; a part and a length go the same way
  const inUseNow = hand.open === "note" || hand.open === "measure" || !!hand.part;
  useEffect(() => {
    if (!card || !inUseNow) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as Element | null)?.closest?.(".cad-field, .cad-note-bar input")) return;
      e.stopPropagation();
      const h = cadHand(id);
      if (h.picked) setCadHand(id, { picked: null });
      else if (h.part) setCadHand(id, { part: null, only: null });
      else if (h.rule.length) setCadHand(id, { rule: [] });
      else setCadHand(id, { open: null });
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [card, id, inUseNow]);

  // Enter keeps the words, and the field going away blurs it: kept once
  const writing = useRef(field);
  writing.current = field;
  const keepWords = (text: string) => {
    const f = writing.current;
    const m = modelRef.current;
    writing.current = null;
    setField(null);
    if (!f || !m || !text.trim()) return;
    putCadNote(id, { id: uid("cn"), kind: "text", on: f.at.on, ink: cadHand(id).ink, points: rounded(f.at.at, m.ball.radius), from: eyeOf(cadView(id).cam, upOf(m)), text: text.trim() });
  };

  /** what the picked note's bar does to it */
  const acts = (n: CadNote): NoteActs => {
    const m = modelRef.current!;
    const r = m.ball.radius;
    const step = (share: number) => reviseCadNote(id, { ...n, points: rounded(shifted(n, toward(eyeOf(cadView(id).cam, upOf(m)), r, share)).points, r) });
    return {
      closer: () => step(0.03),
      farther: () => step(-0.03),
      onto: () => {
        const s = wake();
        if (!s) return;
        const got = s.onto(n.points);
        if (!got.landed) return toast("No part of the model is under it from here: turn it so the note is in front of the part", "warn");
        reviseCadNote(id, { ...n, on: "surface", points: rounded(got.points, r) });
      },
      words: (text) => {
        if (n.kind === "text" && !text) return toast("Words at a point need words: rub it out to take it away", "warn");
        const { text: _was, ...rest } = n;
        reviseCadNote(id, text ? { ...rest, text } : rest);
      },
      voice: (v) => {
        const { voice: _was, ...rest } = n;
        reviseCadNote(id, v ? { ...rest, voice: v } : rest);
      },
      drop: () => {
        dropCadNote(id, n.id);
        setCadHand(id, { picked: null });
      },
      done: () => setCadHand(id, { picked: null }),
    };
  };
  const pressPin = (n: CadNote) => {
    if (tool === "erase") dropCadNote(id, n.id);
    else if (tool === "move") setCadHand(id, { picked: n.id });
    else if (model) glideTo(id, lookFrom(upOf(model), n.from));
  };

  /** look at one part, filling the frame */
  const frame = (p: NonNullable<typeof part>) => {
    const m = modelRef.current;
    if (!m) return;
    const k = cadView(id).apart;
    const b = ballOf(p.box);
    const at = b.centre.map((v, i) => v + p.away[i] * k) as Vec3;
    const ball = ballNow(m);
    const cam = cadView(id).cam;
    // where the part's middle is off the model's, in the frame's own right and up
    const mid = project({ ...cam, zoom: 1, panX: 0, panY: 0, lens: 0 }, upOf(m), ball, 1, at);
    const unit = frameWidth({ ...cam, zoom: 1, lens: 0 }, 1);
    glideTo(id, { zoom: Math.min(6, (ball.radius / b.radius) * 0.62), panX: (mid.x - 0.5) * unit, panY: (0.5 - mid.y) * unit });
  };
  const length = hand.rule.length === 2 ? Math.hypot(...hand.rule[1].map((v, i) => v - hand.rule[0][i])) : 0;

  return (
    <div className={`cad-view${full ? " is-full" : ""}`}>
      <div ref={box} className={`cad-stage is-${tool}${live ? " is-live" : ""}`} onPointerDown={onDown}>
        {still && <img src={still} alt={`${name} in 3D`} draggable={false} />}
        {!still && !err && <div className="cad-loading"><Loading>{`Reading ${name}…`}</Loading></div>}
        {err && <div className="cad-error">{err}</div>}
        {labels && model && assembly && <CadLabels card={id} stage={box} seen={seenParts} assembly={assembly} rules={showRules ? rules : null} ball={() => ballNow(model)} up={chosenUp ?? usualUp(model.units)} />}
        {panel && !editingNotes && (
          <CadTitle panel={panel} bare={FLOWFORM}>{!(full && model) && <CadDetails panel={panel} ext={fileOf(panel).ext} facts={model} rules={many ? rules : null} />}</CadTitle>
        )}
        {panel && full && model && !editingNotes && (
          <div className="cad-side">
            <CadSpecSheet ext={fileOf(panel).ext} feed={panel.feed} facts={model} look={look} up={chosenUp ?? usualUp(model.units)} />
            {many && assembly && <CadPartsList card={id} assembly={assembly} rules={rules} />}
          </div>
        )}
        {part && model && !editingNotes && <CadPartChip key={part.key} card={id} part={part} units={model.units} lit={rules ? litOf(part, rules.lit) : null} onFrame={() => frame(part)} />}
        {measuring && model && hand.rule.map((_, i) => <i key={i} className="cad-point" data-cad-point={i} aria-hidden />)}
        {measuring && model && hand.rule.length === 2 && (
          <output className="cad-length" data-cad-length={length.toFixed(3)}>{`${lengthText(length)}${model.units === "mm" ? " mm" : ""}`}</output>
        )}
        <div ref={pins} className="cad-pins">
          {said.map((n) => (
            <div key={n.id} className={`cad-pin cad-over is-${n.ink}${n.kind === "ink" ? " is-on-stroke" : ""}${n.id === picked?.id ? " is-picked" : ""}`} data-cad-pin={n.id}>
              <button type="button" className="cad-pin-dot" aria-label={`${n.text || "Voice note"}, by ${n.by || "someone"}`} data-tip={`${n.by || "Someone"}${n.text ? `: ${n.text}` : ""}`} onClick={() => pressPin(n)} />
              <span onClick={() => pressPin(n)}>
                {n.text && <b>{n.text}</b>}
                {n.voice && <CadVoicePlay voice={n.voice} />}
              </span>
            </div>
          ))}
        </div>
        {field && (
          <input
            className={`cad-field cad-over is-${hand.ink}${field.x > 0.58 ? " is-left" : ""}`}
            style={{ left: `${field.x * 100}%`, top: `${field.y * 100}%` }}
            autoFocus
            maxLength={280}
            placeholder="Write a note"
            aria-label="Note on the model"
            onBlur={(e) => keepWords(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") keepWords(e.currentTarget.value);
              else if (e.key === "Escape") keepWords("");
            }}
          />
        )}
        {picked && model && <CadNoteBar key={picked.id} note={picked} acts={acts(picked)} />}
        {card && model && <CadGizmo card={id} up={chosenUp ?? usualUp(model.units)} box={() => boxNow(model)} aspect={aspect} />}
      </div>
      {full && dock && <div className="cad-dock">{dock}</div>}
      {info && !card && <div className="cad-info">{info}</div>}
    </div>
  );
}
