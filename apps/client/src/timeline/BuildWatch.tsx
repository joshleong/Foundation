/**
 * "Watch the build", over the grid: the strip at the foot (who, what and where; what an agent said; how much is there;
 * the playing itself) and the camera that goes with the work. `watch.ts` says what is watched; build.ts what to show.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { camera, driveCamera, onHand } from "../state/camera";
import { getState, gridSize, objectWorldRect, requestSnap, sectionFlow, subscribe } from "../state/store";
import { getUi, useUi } from "../state/ui";
import { sectionFocusRect } from "../components/GridViewport";
import { MicGlyph, TimeGlyph } from "../shell/glyphs";
import { BUILD_MINUTES, whenWords } from "./logic";
import { cameraPath, captionAt, sayAt, shotAt, whoWords, type Shot, type View, type Who } from "./build";
import { atWork, getWatch, planWatch, replayWatch, setWatchFollowing, setWatchMinutes, stopWatch, toggleWatchLanes, useBuildKey, useWatch, type Geometry, type Watch } from "./watch";
import { clearBuild, paintBuild } from "./BuildSection";
import "./watch.css";

/** room kept round a framed section, and under it for the strip at its tallest (two lines and a line said) and the names over it */
const EDGE = 28;
const FOOT = 244;
/** and the lanes, while they are out under it */
const foot = () => FOOT + getUi().timelineH;

/** the grid's columns and rows, as one word: when they change the shots are worked out again */
function shapeOf() {
  const { grid, sections } = getState();
  return `${grid.cols.join()}|${grid.rows.join()}|${Object.keys(sections).length}`;
}

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** a nested section is watched from the section that holds it on this level */
function shownSection(id: string) {
  const st = getState();
  for (let i = 0; i < 12; i++) {
    if (st.sections[id]) return st.sections[id];
    const up = st.allSections[id]?.parent;
    if (!up) return null;
    id = up;
  }
  return null;
}

function geometry(): Geometry {
  const st = getState();
  const size = gridSize(st.grid);
  return {
    sectionRect: (id) => {
      const s = shownSection(id);
      // what "frame this section" shows: its cards and its name, not the empty paper under them
      return s ? sectionFocusRect(getState().grid, s) : null;
    },
    fit: (id) => {
      const s = shownSection(id);
      return s ? sectionFlow(s.id).fit : 1;
    },
    cardRect: (id) => {
      const s = getState();
      const o = s.tables[id] ?? s.maps[id] ?? s.notes[id] ?? s.media[id] ?? s.panels[id];
      return o && s.sections[o.sectionId] ? objectWorldRect(o) : null;
    },
    whole: { x: 0, y: 0, ...size },
    view: { w: Math.max(200, camera.width - 2 * EDGE), h: Math.max(160, camera.height - EDGE - foot()) },
  };
}

/** a frame, as the view that holds it above the strip */
function viewOf({ rect: r, cap }: Pick<Shot, "rect" | "cap">): View {
  const w = Math.max(200, camera.width - 2 * EDGE);
  const h = Math.max(160, camera.height - EDGE - foot());
  const scale = Math.min(cap, w / Math.max(1, r.w), h / Math.max(1, r.h));
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 + (foot() - EDGE) / 2 / scale, w: camera.width / scale };
}
const viewNow = (): View => ({ x: (camera.width / 2 - camera.x) / camera.scale, y: (camera.height / 2 - camera.y) / camera.scale, w: camera.width / camera.scale });
function look(v: View) {
  const scale = camera.width / v.w;
  driveCamera(camera.width / 2 - v.x * scale, camera.height / 2 - v.y * scale, scale);
}

/** the camera goes with the work: one way at a time, from wherever the view is to the frame wanted now */
function useFollow(w: Watch | null) {
  const { plan, head } = w ?? {};
  const following = !!w?.following;
  useEffect(() => {
    if (!plan || !head || !following) return;
    // someone who asked for less motion sees the whole grid throughout
    if (reduced()) return look(viewOf(plan.shots[0]));
    let raf = 0;
    let going: unknown = null;
    const go = () => {
      const shot = shotAt(plan.shots, head.playingAt);
      if (shot === going) return;
      const opening = going === null && head.playingAt < 200;
      going = shot;
      cancelAnimationFrame(raf);
      const path = cameraPath(viewNow(), viewOf(shot));
      if (opening) return look(viewOf(shot));
      if (!path.ms) return;
      let at = 0;
      let last = performance.now();
      const step = (now: number) => {
        // with the clock, as the playing is; only a long stop is not caught up
        at += Math.min(250, now - last);
        last = now;
        look(path.at(at / path.ms));
        if (at < path.ms) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    go();
    const off = head.subscribe(go);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [plan, head, following]);
  useEffect(() => (plan ? onHand(() => setWatchFollowing(false)) : undefined), [plan]);
}

export function BuildWatch() {
  const w = useWatch();
  const { read, head, minutes, state } = w ?? {};
  const { timelineH } = useUi();
  // rows grow as cards are measured, and a framing worked out before that is of a smaller grid
  const shape = useSyncExternalStore(subscribe, () => (state === "ready" ? shapeOf() : ""));
  // the grid has to have come in before a build can be framed (an address opens both at once)
  useEffect(() => {
    if (state !== "ready" || !read) return;
    let t: ReturnType<typeof setTimeout>;
    const plan = () => (camera.width && Object.keys(getState().sections).length ? planWatch(geometry()) : (t = setTimeout(plan, 100)));
    plan();
    const again = () => {
      clearTimeout(t);
      t = setTimeout(plan, 250);
    };
    window.addEventListener("resize", again);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", again);
    };
  }, [state, read, minutes]);
  useEffect(() => {
    if (!getWatch()?.plan) return;
    const t = setTimeout(() => planWatch(geometry()), 250);
    return () => clearTimeout(t);
  }, [shape, timelineH]);
  useFollow(w);

  // what is there yet, on the live grid: at each change, and when the grid itself draws something new
  useEffect(() => {
    if (!w?.plan || !head || !read) return;
    let k = -1;
    const onMove = () => {
      if (head.t === null) return stopWatch(); // "Back to now", from the lanes
      const at = read.player.indexAt(head.t);
      if (at === k) return;
      k = at;
      paintBuild();
    };
    onMove();
    const offs = [head.subscribe(onMove), subscribe(() => queueMicrotask(() => paintBuild(true)))];
    const late = setInterval(() => paintBuild(true), 500); // a card that mounted late (a chunk, a picture)
    return () => {
      clearInterval(late);
      clearBuild();
      for (const off of offs) off();
    };
  }, [!!w?.plan, head, read]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!w) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      const at = getWatch();
      if (e.key === "Escape") stopWatch();
      else if (!at?.head || !at.plan) return;
      else if (e.key === " ") at.head.toggle();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") at.head.seekPlaying(at.head.playingAt + (e.key === "ArrowLeft" ? -5000 : 5000));
      else if (e.key.toLowerCase() === "f") setWatchFollowing(true);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [!!w]); // eslint-disable-line react-hooks/exhaustive-deps

  // the grid as it is, whole, when a build is left
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !w) requestSnap({ kind: "all" });
    was.current = !!w;
  }, [w]);

  return w ? <Strip w={w} /> : null;
}

function Strip({ w }: { w: Watch }) {
  const { timelineH } = useUi();
  const idle = useIdle(2600);
  const { plan, head, read } = w;
  // each new line, each new worker in view, each change: nothing between draws
  useBuildKey((x, p, k) => {
    const c = captionAt(x.plan!.captions, p);
    const s = sayAt(x.plan!.lines, p);
    return `${c?.p ?? ""}|${s?.p ?? ""}|${k}|${x.head!.playing}|${p >= x.plan!.pace.length}|${elsewhere(x, p).map((o) => o.key + o.where).join()}`;
  }, "");
  const p = head?.playingAt ?? 0;
  const done = !!plan && p >= plan.pace.length;
  const state = w.state === "error" ? "error" : !plan || !head || !read || w.waiting ? "reading" : done ? "done" : head.playing ? "playing" : "paused";
  const k = read && head?.t != null ? read.player.indexAt(head.t) : 0;
  const counts = read?.script.counts[Math.min(k, read.script.n)];
  const caption = plan ? captionAt(plan.captions, p) : null;
  const say = plan ? sayAt(plan.lines, p) : null;
  const others = plan ? elsewhere(w, p) : [];
  const [over, setOver] = useState(false);
  const awake = !idle || over || state === "error" || state === "paused" || state === "done";
  return (
    <div className="bw" data-tl-watch={state} data-build-at={k} data-build-of={read?.script.n ?? 0} style={{ bottom: timelineH ? timelineH + 12 : undefined }}>
      {!!others.length && (
        <div className="bw-others" data-bw-others>
          {others.map((o) => (
            <span key={o.key} className="bw-other f-glass" style={hue(w, o.key)}>
              <i className="bw-dot" /> <b>{o.name}</b> · {o.where}
            </span>
          ))}
        </div>
      )}
      <section className="bw-strip f-glass" aria-label="Watching the build" onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
        <div className="bw-top">
          <div className="bw-words" aria-live="off">
            {state === "error" ? (
              <p className="bw-line" role="alert">{w.why}</p>
            ) : state === "reading" ? (
              <p className="bw-line">{plan ? "Loading its pictures…" : "Opening the history of this grid…"}</p>
            ) : done ? (
              <Closing w={w} />
            ) : caption ? (
              <p className="bw-line" key={caption.p} data-bw-caption>
                <WhoLabel who={caption.who} style={hue(w, caption.who.key)} />
                <span className="bw-what">
                  {caption.what}
                  {caption.section && read!.names.get(caption.section) ? <span className="bw-where"> in {read!.names.get(caption.section)}</span> : null}
                </span>
              </p>
            ) : (
              <p className="bw-line" data-bw-opening>
                <TimeGlyph size={16} /> <b>From the first change</b> <span className="bw-where">{whenWords(read!.at[0])}</span>
              </p>
            )}
            {say && !done && (
              <p className="bw-say" key={say.p} data-bw-say style={hue(w, say.who.key)}>
                <MicGlyph size={13} />
                <span>
                  {say.who.key !== caption?.who.key && <b>{say.who.name}: </b>}
                  {say.text}
                </span>
              </p>
            )}
          </div>
          {counts && (
            <dl className="bw-counts" data-bw-counts={`${counts.sections},${counts.cards},${counts.wires}`}>
              <Count n={counts.sections} one="section" />
              <Count n={counts.cards} one="card" />
              {!!read!.script.wires.size && <Count n={counts.wires} one="wire" />}
            </dl>
          )}
        </div>
        {plan && <Progress w={w} />}
        <div className={`bw-controls${awake ? " is-awake" : ""}`}>
          <div className="bw-controls-in" inert={!awake}>
            {plan && (
              <>
                <button type="button" className="f-pill" data-bw-play onClick={() => (done ? replayWatch() : head!.toggle())}>
                  {done ? "Watch again" : head!.playing ? "Pause" : "Play"}
                </button>
                <Clock w={w} />
                <span className="tl-speeds" role="radiogroup" aria-label="How long it plays">
                  {BUILD_MINUTES.map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={w.minutes === m} className={`tl-speed${w.minutes === m ? " is-on" : ""}`} onClick={() => setWatchMinutes(m)}>
                      {m} min
                    </button>
                  ))}
                </span>
              </>
            )}
            <span className="bw-gap" />
            {plan && !w.following && !reduced() && (
              <button type="button" className="f-pill" data-bw-follow onClick={() => setWatchFollowing(true)}>
                Follow the work
              </button>
            )}
            {plan && (
              <button type="button" className="f-pill" data-bw-lanes aria-pressed={w.lanes} onClick={toggleWatchLanes}>
                {w.lanes ? "Hide lanes" : "Lanes"}
              </button>
            )}
            <button type="button" className="f-pill" data-bw-close onClick={stopWatch}>
              Back to the grid <kbd>Esc</kbd>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

const hue = (w: Watch, key: string) => {
  const n = w.read?.hues.get(key);
  return n === undefined ? undefined : { ["--crew" as string]: `var(--color-crew-${n})` };
};

/** the name on an agent is a label it was given or gave itself; whose agent it is, is the server's word */
function WhoLabel({ who, style }: { who: Who; style?: React.CSSProperties }) {
  const rest = whoWords(who).slice(who.name.length);
  return (
    <span className={`bw-who is-${who.kind}`} style={style} data-bw-who={whoWords(who)}>
      <i className="bw-dot" /> <b>{who.name}</b>
      {rest && <span className="bw-for">{rest}</span>}
    </span>
  );
}

function Count({ n, one }: { n: number; one: string }) {
  return (
    <div>
      <dd>{n}</dd>
      <dt>{n === 1 ? one : `${one}s`}</dt>
    </div>
  );
}

/** who else is at work, outside the frame: a name and a place each */
function elsewhere(w: Watch, p: number) {
  const { working, shot } = atWork(w, p);
  if (!shot?.sections.length) return [];
  // a section that happens to be in the picture needs no saying either: the frame's, or wherever a person has the view
  const v = w.following && !reduced() ? viewOf(shot) : viewNow();
  const h = (v.w * camera.height) / Math.max(1, camera.width);
  const seen = (id: string) => {
    const s = shownSection(id);
    const r = s && sectionFocusRect(getState().grid, s);
    return !!r && Math.abs(r.x + r.w / 2 - v.x) < v.w / 2 && Math.abs(r.y + r.h / 2 - v.y) < h / 2;
  };
  return working.flatMap((a) => (a.section && !seen(a.section) && w.read!.names.get(a.section) ? [{ key: a.who.key, name: a.who.name, where: w.read!.names.get(a.section)! }] : [])).slice(-4);
}

const span = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return m < 1 ? "under a minute" : m < 60 ? `${m} minute${m === 1 ? "" : "s"}` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};

function Closing({ w }: { w: Watch }) {
  const { makers, at } = w.read!;
  const names = makers.slice(0, 6).map((m) => m.name);
  const more = makers.length - names.length;
  if (more) names.push(`${more} more`);
  const said = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return (
    <p className="bw-line" data-bw-closing>
      <b>{said ? `Built by ${said}` : "As it stands now"}</b>
      <span className="bw-where">in {span(at[at.length - 1] - at[0])}</span>
    </p>
  );
}

/** the moment, in the grid's own time */
function Clock({ w }: { w: Watch }) {
  const el = useRef<HTMLSpanElement>(null);
  const { head } = w;
  useLayoutEffect(() => {
    const put = () => {
      if (el.current) el.current.textContent = whenWords(head!.t);
    };
    put();
    return head!.subscribe(put);
  }, [head]);
  return <span ref={el} className="tl-when" data-bw-clock />;
}

/** how far through the playing: drawn without React, and dragged */
function Progress({ w }: { w: Watch }) {
  const fill = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const { head, plan } = w;
  const length = plan!.pace.length;
  useLayoutEffect(() => {
    const put = () => {
      const k = Math.min(1, head!.playingAt / length);
      if (fill.current) fill.current.style.transform = `scaleX(${k})`;
      bar.current?.setAttribute("aria-valuenow", String(Math.round(k * 100)));
      bar.current?.setAttribute("aria-valuetext", whenWords(head!.t));
    };
    put();
    return head!.subscribe(put);
  }, [head, length]);
  const to = useCallback(
    (x: number) => {
      const r = bar.current!.getBoundingClientRect();
      head!.seekPlaying(((x - r.left) / Math.max(1, r.width)) * length);
    },
    [head, length],
  );
  return (
    <div
      ref={bar}
      className="bw-bar"
      role="slider"
      tabIndex={0}
      aria-label="How far through the build"
      aria-valuemin={0}
      aria-valuemax={100}
      data-bw-bar
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        to(e.clientX);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && to(e.clientX)}
    >
      <span className="bw-track">
        <span ref={fill} className="bw-fill" />
      </span>
    </div>
  );
}

/** the controls fold away once nothing has been touched for a while */
function useIdle(ms: number) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t = setTimeout(() => setIdle(true), ms);
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), ms);
    };
    const on = ["pointermove", "pointerdown", "keydown", "focusin"] as const;
    for (const e of on) window.addEventListener(e, wake, { passive: true });
    return () => {
      clearTimeout(t);
      for (const e of on) window.removeEventListener(e, wake);
    };
  }, [ms]);
  return idle;
}
