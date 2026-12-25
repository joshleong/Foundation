/**
 * A chart card (2026-12-22): a table on this grid drawn as a graph. The spec, the reading of the cells and the words are
 * protocol charts.ts; what each kind draws is charts/ (a pure function from the data and a box to a Scene); this puts a
 * Scene on the page, the same way for all of them (docs/charts.md).
 *
 *  - ChartBody: the live card. It listens to its table in the live sheet and draws again when a cell changes.
 *  - ChartFace: what a chart looks like, from its data alone. The grid as it was draws it with that document's data
 *    (ReplayView.tsx), and #/design with made-up data.
 *
 * It is drawn at the card's own size in vectors, so it is sharp at any zoom and its type stays a reading size on a wide
 * card. The pointer, or the arrow keys once it has focus, brings up what stands at a place; the same values are in a table
 * for a reader who can't see it, and its label says the ranges in words. It is drawn in once, the first time it is seen.
 */

import { memo, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { chartCells, chartData, chartDocFrom, sayAmount, sayBrief, sayChange, sayChart, sayDay, sheetCells, type ChartData, type ChartPoints } from "@foundation/protocol";
import { workbook } from "../engine/workbook";
import { useStoreSlice } from "../state/slices";
import type { PanelMeta } from "../state/store";
import { chartScene } from "../charts";
import type { KeyItem, Scene, Shape, Stop, Tone, Wash } from "../charts/scene";
import { endName } from "./chartLayout";
import { ChartRun } from "./ChartRun";
import "./chart.css";

/** the chart's data from the live sheet: again when a cell of its table changes, or the table comes, goes or is renamed */
function useLiveChart(panel: PanelMeta): ChartData {
  const spec = useMemo(() => chartDocFrom(panel.chart), [panel.chart]);
  const table = spec?.table ?? null;
  const meta = useStoreSlice((s) => (table ? s.tables[table] : undefined), Object.is);
  const [turn, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!table) return;
    // what changed between drawing and listening
    again();
    return workbook.subscribe(table, again);
  }, [table]);
  const there = !!meta;
  const name = meta?.name ?? "";
  const formats = meta?.cellFormat;
  return useMemo(() => {
    if (!spec) return { ok: false, code: "no-column", why: "This chart’s settings can’t be read." };
    const t = there && table ? workbook.getTable(table) : undefined;
    return chartData(spec, t ? { name, cells: chartCells(sheetCells(t), formats) } : null);
    // `turn` is the sheet's own change
  }, [spec, table, there, name, formats, turn]);
}

export function ChartBody({ panel }: { panel: PanelMeta }) {
  return <ChartFace title={panel.name} data={useLiveChart(panel)} w={panel.w} h={panel.h} />;
}

const ink = (t: Tone | undefined) => (t === "card" ? "var(--color-raise)" : t ? `var(--chart-${t})` : undefined);
const toned = (t: Tone | undefined) => (t ? ({ "--tone": ink(t) } as CSSProperties) : undefined);
/** a table for a reader who can't see the chart, up to here; past it the label's ranges stand for it */
const SPOKEN_ROWS = 120;
const SPOKEN_SERIES = 12;
const sayOf = (d: ChartPoints, v: number | null | undefined) => (v === null || v === undefined ? "" : d.dates ? sayDay(v) : sayAmount(v, d.unit));

export const ChartFace = memo(function ChartFace({ title, data, w, h }: { title: string; data: ChartData; w: number; h: number }) {
  const id = useId();
  return (
    <figure className="chart" data-chart={data.ok ? data.type : "none"} aria-labelledby={`${id}t`}>
      <figcaption className="chart-title" id={`${id}t`}>
        {title}
      </figcaption>
      {data.ok ? (
        <Drawn title={title} data={data} w={w} h={h} />
      ) : (
        <p className="chart-none" data-chart-why={data.code}>
          {data.why}
        </p>
      )}
      {data.ok && data.notes.length > 0 && (
        <p className="chart-note" data-chart-note>
          {data.notes.join(" ")}
        </p>
      )}
    </figure>
  );
});

/** the charts already drawn in since the page opened: panning back to one doesn't play it again */
const drawnIn = new Set<string>();

/** true from when the chart is first seen until it has been drawn in */
function useEntry(box: React.RefObject<HTMLElement | null>, name: string): "wait" | "play" | undefined {
  const [state, set] = useState<"wait" | "play" | undefined>(() => (drawnIn.has(name) || typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches ? undefined : "wait"));
  useEffect(() => {
    const el = box.current;
    if (!el || state !== "wait") return;
    const io = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      drawnIn.add(name);
      set("play");
    });
    io.observe(el);
    return () => io.disconnect();
  }, [box, name, state]);
  useEffect(() => {
    if (state !== "play") return;
    const t = setTimeout(() => set(undefined), 1400);
    return () => clearTimeout(t);
  }, [state]);
  return state;
}

/** the stop under a point: the one whose box holds it, else the nearest */
function stopAt(stops: Stop[], x: number, y: number): number {
  const held = stops.findIndex((s) => s.box && x >= s.box.x && x < s.box.x + s.box.w && y >= s.box.y && y < s.box.y + s.box.h);
  if (held >= 0) return held;
  const far = (s: Stop) => (s.y === undefined ? Math.abs(s.x - x) : Math.hypot(s.x - x, s.y - y));
  return stops.reduce((m, s, i) => (far(s) < far(stops[m]!) ? i : m), 0);
}

function Drawn({ title, data, w, h }: { title: string; data: ChartPoints; w: number; h: number }) {
  // the plot's own box: the card's size less its title, measured, since a section can stretch a card
  const box = useRef<HTMLDivElement>(null);
  const wash = useId();
  const [size, setSize] = useState({ w: Math.max(160, w - 32), h: Math.max(100, h - 88) });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize((was) => (el.clientWidth && el.clientHeight && (el.clientWidth !== was.w || el.clientHeight !== was.h) ? { w: el.clientWidth, h: el.clientHeight } : was));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scene = useMemo(() => chartScene(data, size), [data, size]);
  // a bar moves to its new height when its number changes; when the card is resized it is simply there
  const drawnAt = useRef(size);
  const eases = drawnAt.current === size;
  useEffect(() => {
    drawnAt.current = size;
  }, [size]);
  const entry = useEntry(box, `${data.type}|${title}`);

  const [at, setAt] = useState<number | null>(null);
  const n = scene.stops.length;
  const on = at !== null && at < n ? scene.stops[at]! : null;

  const keys = (e: React.KeyboardEvent) => {
    const now = at ?? n - 1;
    const next = { ArrowLeft: now - 1, ArrowRight: now + 1, ArrowUp: now - 1, ArrowDown: now + 1, Home: 0, End: n - 1 }[e.key];
    if (next === undefined && e.key !== "Escape") return;
    if (e.key === "Escape" && on === null) return;
    // the grid's own arrows stay out of it while a value is being read
    e.stopPropagation();
    e.preventDefault();
    setAt(next === undefined ? null : Math.min(n - 1, Math.max(0, next)));
  };
  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    // the card is scaled by the grid: the pointer's place in the chart's own px
    if (r.width && n) setAt(stopAt(scene.stops, ((e.clientX - r.left) / r.width) * scene.w, ((e.clientY - r.top) / r.height) * scene.h));
  };
  const said = data.series.slice(0, SPOKEN_SERIES);

  return (
    <>
      {data.headline && (
        <p className="chart-headline" data-chart-headline>
          <b>{data.headline.change ? sayChange(data.headline.value) : sayBrief(data.headline.value, data.unit)}</b> <span>{data.headline.label}</span>
        </p>
      )}
      {scene.key && (
        <ul className="chart-key" aria-hidden>
          {scene.key.map((k) => (
            <li key={k.name}>
              <Swatch {...k} />
              {k.name}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={box}
        className="chart-plot"
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`${title}. ${sayChart(data)}`}
        style={{ fontSize: `var(--text-${scene.font})` }}
        onPointerMove={point}
        onPointerLeave={() => setAt(null)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setAt((r) => r ?? n - 1)}
        onBlur={() => setAt(null)}
        onKeyDown={keys}
      >
        <SceneArt scene={scene} wash={wash} entry={entry} eases={eases} />
        {scene.run && <ChartRun run={scene.run} w={scene.w} h={scene.h} late={entry !== undefined} onOver={() => setAt(null)} />}
        {on && (
          <svg className="chart-over" width={scene.w} height={scene.h} viewBox={`0 0 ${scene.w} ${scene.h}`} aria-hidden>
            {on.on?.map((s, i) => <Mark key={i} s={s} wash={wash} />)}
          </svg>
        )}
        {on && <Readout stop={on} w={scene.w} h={scene.h} />}
        <span className="f-sr-only" aria-live="polite">
          {on && [on.title, ...on.rows.map((r) => `${r.name} ${r.value === "—" ? "no value" : r.value}`.trim())].join(", ")}
        </span>
      </div>
      {scene.says && <p className="chart-says">{scene.says}</p>}
      {data.x.labels.length <= SPOKEN_ROWS && (
        <table className="f-sr-only">
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{data.x.name}</th>
              {data.to && <th scope="col">To</th>}
              {said.map((s) => (
                <th key={s.name} scope="col">
                  {endName(s)}
                </th>
              ))}
              {data.target && <th scope="col">{data.target.name}</th>}
            </tr>
          </thead>
          <tbody>
            {data.x.labels.map((l, i) => (
              <tr key={i}>
                <th scope="row">{l}</th>
                {data.to && <td>{data.to[i]}</td>}
                {said.map((s) => (
                  <td key={s.name}>{sayOf(data, s.values[i])}</td>
                ))}
                {data.target && <td>{sayOf(data, data.target.values[i])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** marks that come in one after another, up to here; past it they come in together */
const ONE_BY_ONE = 80;
const SceneArt = memo(function SceneArt({ scene, wash, entry, eases }: { scene: Scene; wash: string; entry: "wait" | "play" | undefined; eases: boolean }) {
  const last = Math.max(0, ...scene.shapes.map((s) => s.order ?? 0));
  const apart = scene.shapes.length <= ONE_BY_ONE;
  const frame = scene.shapes.filter((s) => FRAME.has(s.cls ?? ""));
  const marks = scene.shapes.filter((s) => !FRAME.has(s.cls ?? ""));
  return (
    <svg width={scene.w} height={scene.h} viewBox={`0 0 ${scene.w} ${scene.h}`} aria-hidden data-eases={(eases && !entry) || undefined} data-enter={scene.enter} data-entry={entry} style={{ "--foot": `${scene.foot ?? scene.h}px` } as CSSProperties}>
      {scene.fills && (
        <defs>
          {scene.fills.map((g, i) => (
            <Gradient key={i} id={`${wash}${i}`} g={g} />
          ))}
        </defs>
      )}
      {frame.map((s, i) => (
        <Mark key={i} s={s} wash={wash} />
      ))}
      <g className="chart-marks">
        {marks.map((s, i) => (
          <Mark key={s.i !== undefined ? `${s.cls}${s.as}${s.s ?? 0}:${s.i}` : `n${i}`} s={s} wash={wash} delay={entry && apart && last ? (s.order ?? 0) / last : 0} />
        ))}
      </g>
      {scene.words.map((t, i) => (
        <text key={i} className={`chart-${t.as}${t.over ? " is-over" : ""}${t.halo ? " is-halo" : ""}`} x={t.x} y={t.y} textAnchor={t.anchor} data-s={t.s}>
          {t.lines.map((l, k) => (
            <tspan key={k} x={t.x} dy={k ? "1.2em" : 0}>
              {l}
            </tspan>
          ))}
        </text>
      ))}
    </svg>
  );
});
/** what stands still while the marks come in */
const FRAME = new Set(["chart-guide", "chart-guide-end", "chart-ruler", "chart-floor", "chart-track"]);

function Mark({ s, wash, delay }: { s: Shape; wash: string; delay?: number }) {
  const bar = s.cls === "chart-bar" && s.as === "fill";
  return (
    <path
      className={`is-${s.as}${s.cls ? ` ${s.cls}` : ""}`}
      d={s.d}
      data-s={s.s}
      data-i={s.i}
      data-v={s.v}
      data-status={s.status}
      strokeWidth={s.width}
      strokeDasharray={s.dash}
      opacity={s.opacity}
      style={{ ...toned(s.tone), ...(s.fill !== undefined ? { "--tone": `url(#${wash}${s.fill})` } : {}), ...(bar ? { d: `path("${s.d}")` } : {}), ...(delay ? { "--late": delay } : {}) } as CSSProperties}
    />
  );
}

function Gradient({ id, g }: { id: string; g: Wash }) {
  const stops = g.stops.map((s, i) => <stop key={i} offset={s.at} style={{ stopColor: ink(s.tone) }} stopOpacity={s.opacity} />);
  return g.r ? (
    <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={g.x1} cy={g.y1} r={g.r}>
      {stops}
    </radialGradient>
  ) : (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
      {stops}
    </linearGradient>
  );
}

/** a mark as what its numbers are: solid, fine lines, dots */
function Swatch({ tone, status, mark, opacity }: Partial<KeyItem>) {
  return (
    <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden style={toned(tone)} opacity={opacity}>
      {tone && (mark === "ring" ? <circle className="is-stroke" strokeWidth="1.5" cx="7" cy="5" r="3.5" /> : mark === "line" ? <path className="is-stroke" strokeWidth="1.5" strokeDasharray="3 2.5" d="M0 5H14" /> : status === "projected" ? <path className="is-stroke" strokeWidth="1.5" d="M1.5 1V9M5.2 1V9M8.8 1V9M12.5 1V9" /> : status === "simulated" ? <path className="is-dots" strokeWidth="2.4" d="M2 2.5h.01M7 2.5h.01M12 2.5h.01M2 7.5h.01M7 7.5h.01M12 7.5h.01" /> : <rect className="is-fill" x="0" y="1" width="14" height="8" rx="1.5" />)}
    </svg>
  );
}

/** what stands at one place: the value first, then whose it is */
function Readout({ stop, w, h }: { stop: Stop; w: number; h: number }) {
  const side = stop.x > w / 2;
  const low = stop.y !== undefined && stop.y > h / 2;
  return (
    <div className="chart-readout" data-chart-readout style={{ ...(side ? { right: w - stop.x + 10 } : { left: stop.x + 10 }), ...(stop.y === undefined ? { top: 0 } : low ? { bottom: h - stop.y + 10 } : { top: stop.y + 10 }) }} aria-hidden>
      <span className="chart-readout-at">{stop.title}</span>
      {stop.rows.map((r, i) =>
        r.value ? (
          <span key={i} className="chart-readout-row">
            <Swatch tone={r.tone} status={r.status} />
            <b>{r.value}</b>
            <span>{r.name}</span>
          </span>
        ) : (
          <span key={i} className="chart-readout-note">
            {r.name}
          </span>
        ),
      )}
    </div>
  );
}
