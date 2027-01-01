/**
 * A checklist's parts in their model, beside the rules and tests (2026-12-14, Josh: "bring up the relevant parts …
 * a 3D diagram of the whole ODU cad, and connect it and point out those parts … selecting rules, parts and uis and
 * driving a cad to the right side").
 *
 * The card names a CAD card on the grid and the rows' column whose values name the model's bodies (protocol
 * `ChecklistDoc.model`). What is picked or pointed at on the checklist (a rule, a test, a hazard, a failing part, a
 * row picked in the parts table) lights its parts here: failing, passing or not read yet, the rest of the unit a faint
 * ghost, the camera gliding to frame them, and each lit part labelled at the side with a line to where it is, what it
 * is and what it fails. Nothing picked: every part a rule covers, in its worst tone, on the whole unit. Under the view
 * the same parts as a list; a press on one (or on a part in the model) picks it.
 *
 * The view is live (one WebGL context) while something changes and for a moment after, then a still (cad/parts.ts).
 * The file is read the way its own card reads it (panels/fileCard.ts, presigned on the Beta line).
 */
import { Loading } from "../components/Loading";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isNight, onLook } from "@foundation/ui";
import { HAZARD_WORD, partKey, partsLit, type CheckFocus, type CheckItem, type CheckRow, type ChecklistModel as ModelLink, type ChecklistRun, type LitPart, type PartTone } from "@foundation/protocol";
import { loadModel, type Model } from "../cad/model";
import { partsStage, type BodyLook, type PartsCam, type PartsStage } from "../cad/parts";
import { bodiesOf, frameOf, litKey, middleOf, type PartBody } from "../cad/partBodies";
import { ease, type Vec3 } from "../cad/camera";
import { getState, subscribe } from "../state/store";
import { fetchFile } from "../lib/api";
import { whenCalm } from "../lib/calm";
import { fileOf } from "./fileCard";
import { assetSrc, useFlowformSrc } from "../flowform/media";
import { activeBoard } from "../sync/board";
import "./checklist-model.css";

/** a model read once per file on this page: its bodies and their keys */
const loaded = new Map<string, Promise<{ model: Model; bodies: PartBody[] }>>();
function load(url: string, name: string) {
  const key = `${url}|${name}`;
  let p = loaded.get(key);
  if (!p) {
    p = (async () => {
      const bytes = new Uint8Array(await (await fetchFile(url)).arrayBuffer());
      const model = await loadModel(name, bytes);
      return { model, bodies: bodiesOf(model) };
    })();
    p.catch(() => loaded.delete(key));
    loaded.set(key, p);
  }
  return p;
}

const TONE_WORD: Record<PartTone, string> = { fail: "Fails", pass: "Passes", open: "Not read yet" };
const ORDER: Record<PartTone, number> = { fail: 0, open: 1, pass: 2 };
/** how long the view stays live after the last change */
const REST_MS = 1400;
const GLIDE_MS = 520;
/** labels a side holds before the rest are counted */
const PER_SIDE = 7;
const LABEL_H = 38;

/** what is picked, in words */
function focusWords(f: CheckFocus, items: readonly CheckItem[], lit: ReadonlyMap<string, LitPart>): string {
  if (!f) return "Every part a rule covers";
  if ("hazard" in f) return `${HAZARD_WORD[f.hazard]} rules`;
  if ("part" in f) return lit.get(partKey(f.part))?.label ?? f.part;
  const i = items.find((x) => x.id === f.item);
  return i ? `${i.kind === "rule" ? "Rule" : "Test"} · ${i.title}` : "";
}

interface Callout {
  key: string;
  part: LitPart;
  /** where the part is, and where its label stands, in the view's pixels */
  ax: number;
  ay: number;
  side: "left" | "right";
  ly: number;
}

export function ChecklistModel({
  link,
  items,
  run,
  arrived,
  focus,
  hover,
  onFocus,
  given,
}: {
  link: ModelLink;
  /** a model made here, in place of the card's file (#/design) */
  given?: { name: string; model: Model };
  items: readonly CheckItem[];
  run: ChecklistRun;
  arrived: { columns: string[]; rows: CheckRow[] } | null;
  focus: CheckFocus;
  /** what the pointer is on in the checklist: shown while it is there, over what is picked */
  hover: CheckFocus;
  onFocus: (f: CheckFocus) => void;
}) {
  const panel = useSyncExternalStore(subscribe, () => getState().panels[link.card]);
  const file = panel ? fileOf(panel) : null;
  const room = activeBoard()?.roomState() ? activeBoard()!.boardId : null;
  const presigned = useFlowformSrc(room && panel?.fileId ? assetSrc(room, panel.fileId) : null);
  const url = room && panel?.fileId ? presigned : file?.url;

  const [got, setGot] = useState<{ model: Model; bodies: PartBody[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (given) return setGot({ model: given.model, bodies: bodiesOf(given.model) });
    if (!url || !file) return;
    let alive = true;
    load(url, file.name).then(
      (g) => alive && (setGot(g), setErr(null)),
      (e: Error) => alive && setErr(e.message),
    );
    return () => {
      alive = false;
    };
  }, [url, file?.name, given]); // eslint-disable-line react-hooks/exhaustive-deps

  const [overPart, setOverPart] = useState<string | null>(null);
  // the same pick is the same object, so nothing lit is worked out (and drawn) again until it changes
  const shownKey = JSON.stringify(overPart ? { part: overPart } : (hover ?? focus));
  const shown: CheckFocus = useMemo(() => JSON.parse(shownKey) as CheckFocus, [shownKey]);
  const lit = useMemo(() => partsLit(items, run, arrived, link.by, shown), [items, run, arrived, link.by, shown]);
  const every = useMemo(() => partsLit(items, run, arrived, link.by, null), [items, run, arrived, link.by]);
  // each body's look, and the bodies of each lit part
  const { looks, byKey } = useMemo(() => {
    const looks = new Map<PartBody["mesh"], BodyLook>();
    const byKey = new Map<string, PartBody[]>();
    for (const b of got?.bodies ?? []) {
      const k = litKey(b, lit);
      if (k) {
        looks.set(b.mesh, lit.get(k)!.tone);
        byKey.set(k, [...(byKey.get(k) ?? []), b]);
      } else looks.set(b.mesh, shown ? "ghost" : "plain");
    }
    return { looks, byKey };
  }, [got, lit, shown]);
  const parts = useMemo(() => [...lit.entries()].sort(([, a], [, b]) => ORDER[a.tone] - ORDER[b.tone] || a.name.localeCompare(b.name)), [lit]);
  const missing = parts.filter(([k]) => !byKey.has(k)).length;
  const counts = useMemo(() => {
    const c = { fail: 0, pass: 0, open: 0 };
    for (const [, p] of parts) c[p.tone]++;
    return c;
  }, [parts]);

  // ---------- the view ----------
  const box = useRef<HTMLDivElement>(null);
  const stageRef = useRef<PartsStage | null>(null);
  const [still, setStill] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [callouts, setCallouts] = useState<{ list: Callout[]; more: number; w: number; h: number }>({ list: [], more: 0, w: 0, h: 0 });
  const cam = useRef<PartsCam>({ yaw: -0.62, pitch: 0.38, at: [0, 0, 0], radius: 1 });
  const glide = useRef<{ from: Pick<PartsCam, "at" | "radius">; to: Pick<PartsCam, "at" | "radius">; t0: number } | null>(null);
  const restTimer = useRef(0);
  const raf = useRef(0);
  const dragging = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [night, setNight] = useState(isNight());
  useEffect(() => onLook(() => setNight(isNight())), []);

  const zUp = got?.model.units === "mm";
  const sizeOf = () => ({ w: Math.max(200, box.current?.offsetWidth ?? 0), h: Math.max(160, box.current?.offsetHeight ?? 0) });

  const place = (s: PartsStage, w: number, h: number) => {
    const all: Callout[] = [];
    for (const [k, p] of parts) {
      const bs = byKey.get(k);
      if (!bs) continue;
      const q = s.project(middleOf(bs));
      if (!q.front || q.x < -0.05 || q.x > 1.05 || q.y < -0.05 || q.y > 1.05) continue;
      all.push({ key: k, part: p, ax: q.x * w, ay: q.y * h, side: q.x < 0.5 ? "left" : "right", ly: 0 });
    }
    let more = 0;
    const out: Callout[] = [];
    for (const side of ["left", "right"] as const) {
      const mine = all.filter((c) => c.side === side);
      // the failing first when there are more than fit
      const kept = mine.length > PER_SIDE ? [...mine].sort((a, b) => ORDER[a.part.tone] - ORDER[b.part.tone]).slice(0, PER_SIDE) : mine;
      more += mine.length - kept.length;
      kept.sort((a, b) => a.ay - b.ay);
      // stacked down the side in the order the parts stand, none over another, all inside the view
      let y = 8;
      for (const c of kept) {
        c.ly = Math.max(y, Math.min(c.ay - LABEL_H / 2, h - 8 - LABEL_H * (kept.length - kept.indexOf(c))));
        y = c.ly + LABEL_H + 4;
        out.push(c);
      }
    }
    const next = { list: out, more, w, h };
    const sig = (c: typeof next) => `${c.w}|${c.h}|${c.more}|${c.list.map((x) => `${x.key}:${Math.round(x.ax)},${Math.round(x.ay)},${Math.round(x.ly)},${x.part.tone}`).join(";")}`;
    setCallouts((was) => (sig(was) === sig(next) ? was : next));
  };

  const draw = () => {
    const s = stageRef.current;
    if (!s || !got) return;
    const { w, h } = sizeOf();
    const drawn = box.current ? box.current.getBoundingClientRect().width / Math.max(1, box.current.offsetWidth) : 1;
    // in steps, so a zoom doesn't have it made again at every frame
    s.resize(w, h, 2 ** (Math.ceil(Math.log2(Math.max(0.5, drawn)) * 2) / 2));
    s.show(looks, night, cam.current);
    place(s, w, h);
  };

  const rest = () => {
    window.clearTimeout(restTimer.current);
    restTimer.current = window.setTimeout(() => {
      if (dragging.current || glide.current || box.current?.matches(":hover")) return rest();
      const s = stageRef.current;
      if (!s) return;
      setStill(s.still());
      s.canvas.remove();
      s.dispose();
      stageRef.current = null;
      setLive(false);
    }, REST_MS);
  };

  const wake = () => {
    if (!got || !box.current) return;
    if (!stageRef.current) {
      const { w, h } = sizeOf();
      const s = partsStage(got.model, got.bodies, w, h, zUp);
      s.canvas.className = "ckmodel-canvas";
      box.current.prepend(s.canvas);
      stageRef.current = s;
      setLive(true);
    }
    draw();
    rest();
  };

  // glide to frame what is lit, from wherever the camera is
  const lastFrameKey = useRef("");
  useLayoutEffect(() => {
    if (!got) return;
    const lb = [...byKey.values()].flat();
    const found = frameOf(lb, got.bodies);
    // room for the labels down each side: the part fits between them. With nothing to label, the unit fills the view
    const { w } = sizeOf();
    const to = { ...found, radius: found.radius * (lb.length ? Math.min(1.8, w / Math.max(200, w - 2 * 150)) : 1.04) };
    const key = `${to.at.map((v) => v.toFixed(2)).join(",")}|${to.radius.toFixed(2)}`;
    if (!lastFrameKey.current) {
      // first sight: no glide
      cam.current = { ...cam.current, ...to };
      lastFrameKey.current = key;
      // a scene is set up once the camera is still, in a gap the page has: a grid coming in, or a zoom, isn't held up by it
      return whenCalm(wake);
    }
    if (key !== lastFrameKey.current) {
      lastFrameKey.current = key;
      glide.current = { from: { at: cam.current.at, radius: cam.current.radius }, to, t0: performance.now() };
      cancelAnimationFrame(raf.current);
      const step = () => {
        const g = glide.current;
        if (!g) return;
        const k = Math.min(1, (performance.now() - g.t0) / GLIDE_MS);
        const e = ease(k);
        cam.current = { ...cam.current, at: g.from.at.map((v, i) => v + (g.to.at[i] - v) * e) as Vec3, radius: g.from.radius + (g.to.radius - g.from.radius) * e };
        draw();
        if (k < 1) raf.current = requestAnimationFrame(step);
        else glide.current = null;
      };
      wake();
      raf.current = requestAnimationFrame(step);
    } else wake();
  }, [got, looks, night]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      window.clearTimeout(restTimer.current);
      const s = stageRef.current;
      if (s) {
        s.canvas.remove();
        s.dispose();
      }
      stageRef.current = null;
    },
    [],
  );

  // a drag turns it; a press without one picks the part under it (or puts the pick down)
  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const onDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragging.current = { x: e.clientX, y: e.clientY, moved: false };
    wake();
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragging.current;
    if (!d) {
      if (!stageRef.current) return;
      const p = at(e);
      const b = stageRef.current.pick(p.x, p.y, false);
      const k = b ? b.keys.find((x) => every.has(x)) : undefined;
      setOverPart(k ? every.get(k)!.name : null);
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    const c = cam.current;
    cam.current = { ...c, yaw: c.yaw - dx * 0.009, pitch: Math.max(-1.35, Math.min(1.35, c.pitch + dy * 0.007)) };
    draw();
    rest();
  };
  const onUp = (e: React.PointerEvent) => {
    const d = dragging.current;
    dragging.current = null;
    if (!d || d.moved || !stageRef.current) return;
    const p = at(e);
    const b = stageRef.current.pick(p.x, p.y, true);
    const k = b ? b.keys.find((x) => every.has(x)) : undefined;
    onFocus(k ? { part: every.get(k)!.name } : null);
  };

  const name = given?.name ?? panel?.name ?? "the model";
  // a part on its own has room to say all it fails
  const labelW = callouts.list.length === 1 ? 240 : 150;
  return (
    <aside className="ckmodel" data-ckmodel onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header className="ckmodel-head">
        <span className="ckmodel-kicker">In the model</span>
        <span className="ckmodel-name" title={name}>
          {name}
        </span>
      </header>
      <div className="ckmodel-focus" data-ckmodel-focus>
        <span className="ckmodel-focus-words">{focusWords(shown, items, every)}</span>
        {focus && !hover && !overPart && (
          <button type="button" className="ckmodel-clear" onClick={() => onFocus(null)} aria-label="Show every part">
            ×
          </button>
        )}
      </div>
      <ul className="ckmodel-legend" aria-label="How the lit parts stand">
        {(["fail", "open", "pass"] as const).map((t) => (
          <li key={t} data-tone={t} data-none={!counts[t] || undefined}>
            <i aria-hidden />
            {TONE_WORD[t]} <b>{counts[t]}</b>
          </li>
        ))}
      </ul>

      <div
        ref={box}
        className={`ckmodel-view${live ? " is-live" : ""}`}
        data-ckmodel-view
        onPointerEnter={wake}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => setOverPart(null)}
        onDoubleClick={() => onFocus(null)}
      >
        {!live && still && <img className="ckmodel-still" src={still} alt={`${name}, its parts lit`} draggable={false} />}
        {!got && !err && <p className="ckmodel-wait">{url || given ? <Loading>Reading the model…</Loading> : "The model's card isn't on this grid."}</p>}
        {err && <p className="ckmodel-wait">{err}</p>}
        {got && (
          <svg className="ckmodel-leaders" width={callouts.w} height={callouts.h} aria-hidden>
            {callouts.list.map((c) => {
              const lx = c.side === "left" ? labelW : callouts.w - labelW;
              const y = c.ly + LABEL_H / 2;
              return (
                <g key={c.key} data-tone={c.part.tone}>
                  <path d={`M${lx} ${y}L${lx + (c.side === "left" ? 14 : -14)} ${y}L${c.ax} ${c.ay}`} />
                  <circle cx={c.ax} cy={c.ay} r={3.2} />
                </g>
              );
            })}
          </svg>
        )}
        {callouts.list.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`ckmodel-callout is-${c.side}`}
            data-tone={c.part.tone}
            data-focus={(focus && "part" in focus && partKey(focus.part) === c.key) || undefined}
            style={{ top: c.ly, width: labelW }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerEnter={() => setOverPart(c.part.name)}
            onPointerLeave={() => setOverPart(null)}
            onClick={() => onFocus({ part: c.part.name })}
          >
            <b>{c.part.name}</b>
            <span>{(callouts.list.length === 1 ? c.part.fails.join(" · ") : c.part.fails[0]) || c.part.label.split(" · ").slice(1).join(" · ") || TONE_WORD[c.part.tone]}</span>
          </button>
        ))}
        {callouts.more > 0 && <span className="ckmodel-more">+{callouts.more} more below</span>}
      </div>

      <ul className="ckmodel-parts" aria-label="The parts lit">
        {parts.map(([k, p]) => (
          <li key={k}>
            <button
              type="button"
              data-tone={p.tone}
              data-focus={(focus && "part" in focus && partKey(focus.part) === k) || undefined}
              data-absent={!byKey.has(k) || undefined}
              onPointerEnter={() => setOverPart(p.name)}
              onPointerLeave={() => setOverPart(null)}
              onClick={() => onFocus(focus && "part" in focus && partKey(focus.part) === k ? null : { part: p.name })}
            >
              <i aria-hidden />
              <span className="ckmodel-part-label">{p.label}</span>
              <span className="ckmodel-part-why">{p.fails.length ? p.fails.join(" · ") : byKey.has(k) ? TONE_WORD[p.tone] : "not in the model"}</span>
            </button>
          </li>
        ))}
        {!parts.length && <li className="ckmodel-none">No part in the rows is covered by this.</li>}
      </ul>
      {missing > 0 && <p className="ckmodel-note">{missing === 1 ? "One part isn't" : `${missing} parts aren't`} in the model by their {link.by}.</p>}
    </aside>
  );
}
