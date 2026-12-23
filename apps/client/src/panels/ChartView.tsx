/**
 * A chart card (2026-12-22): a table on this grid drawn as a graph. The spec, the reading of the cells and the words are
 * protocol charts.ts; where the marks stand is chartLayout.ts; this puts them on the page.
 *
 *  - ChartBody: the live card. It listens to its table in the live sheet and draws again when a cell changes.
 *  - ChartFace: what a chart looks like, from its data alone. The grid as it was draws it with that document's data
 *    (ReplayView.tsx), and #/design with made-up data.
 *
 * It is drawn at the card's own size in vectors, so it is sharp at any zoom and its type stays a reading size on a wide
 * card. The pointer, or the arrow keys once it has focus, brings up every series' value at a place; the same values are in
 * a table for a reader who can't see it, and its label says the ranges in words.
 */

import { memo, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { chartCells, chartData, chartDocFrom, sayAmount, sayChart, sheetCells, type ChartData, type ChartPoints, type ChartSeries } from "@foundation/protocol";
import { workbook } from "../engine/workbook";
import { useStoreSlice } from "../state/slices";
import type { PanelMeta } from "../state/store";
import { chartLayout, endName, nearestRow } from "./chartLayout";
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

const tone = (s: number) => ({ "--tone": `var(--chart-${s + 1})` }) as CSSProperties;
/** a table for a reader who can't see the chart, up to here; past it the label's ranges stand for it */
const SPOKEN_ROWS = 120;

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

function Drawn({ title, data, w, h }: { title: string; data: ChartPoints; w: number; h: number }) {
  // the plot's own box: the card's size less its title, measured, since a section can stretch a card
  const box = useRef<HTMLDivElement>(null);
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
  const at = useMemo(() => chartLayout(data, size), [data, size]);
  // a bar moves to its new height when its number changes; when the card is resized it is simply there
  const drawnAt = useRef(size);
  const eases = drawnAt.current === size;
  useEffect(() => {
    drawnAt.current = size;
  }, [size]);

  const [row, setRow] = useState<number | null>(null);
  const n = data.x.labels.length;
  const on = row !== null && row < n ? row : null;
  const bars = data.type === "bar" || data.type === "stacked";
  const keyed = !at.ends && (data.series.length > 1 || data.series.some((s) => s.status));

  const keys = (e: React.KeyboardEvent) => {
    const now = on ?? n - 1;
    const next = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: n - 1 }[e.key];
    if (next === undefined && e.key !== "Escape") return;
    if (e.key === "Escape" && on === null) return;
    // the grid's own arrows stay out of it while a value is being read
    e.stopPropagation();
    e.preventDefault();
    setRow(next === undefined ? null : Math.min(n - 1, Math.max(0, next)));
  };
  const point = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    // the card is scaled by the grid: the pointer's place in the chart's own px
    if (r.width) setRow(nearestRow(at.xs, ((e.clientX - r.left) / r.width) * at.w));
  };
  const { plot, font } = at;
  const baseline = plot.y + plot.h;

  return (
    <>
      {keyed && (
        <ul className="chart-key" aria-hidden>
          {data.series.map((s, i) => (
            <li key={s.name} style={tone(i)}>
              <Swatch s={s} bar={bars} />
              {endName(s)}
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
        style={{ fontSize: `var(--text-${font})` }}
        onPointerMove={point}
        onPointerLeave={() => setRow(null)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setRow((r) => r ?? n - 1)}
        onBlur={() => setRow(null)}
        onKeyDown={keys}
      >
        <svg width={at.w} height={at.h} viewBox={`0 0 ${at.w} ${at.h}`} aria-hidden data-eases={eases || undefined}>
          {at.axis && (
            <text className="chart-axis" x={0} y={font}>
              {at.axis}
            </text>
          )}
          {at.ticks.map((t) => (
            <g key={t.label}>
              <line className={`chart-line${t.zero ? " is-zero" : ""}`} x1={plot.x} x2={plot.x + plot.w} y1={t.y} y2={t.y} />
              <text className="chart-tick" x={plot.x - 8} y={t.y} dy="0.35em" textAnchor="end">
                {t.label}
              </text>
            </g>
          ))}
          {at.xLabels.map((l) => (
            <text key={`${l.x}${l.lines[0]}`} className="chart-tick" x={l.x} y={baseline + font + 6} textAnchor={l.anchor}>
              {l.lines.map((t, i) => (
                <tspan key={i} x={l.x} dy={i ? "1.2em" : 0}>
                  {t}
                </tspan>
              ))}
            </text>
          ))}
          {on !== null && (bars ? <rect className="chart-band" x={at.xs[on]! - at.band / 2} y={plot.y} width={at.band} height={plot.h} /> : <line className="chart-cross" x1={at.xs[on]} x2={at.xs[on]} y1={plot.y} y2={baseline} />)}
          {at.bars.map((b) => (
            <path key={`${b.s}:${b.i}`} className="chart-bar" data-status={data.series[b.s]!.status} data-s={b.s} data-i={b.i} data-v={b.v} d={b.d} style={{ ...tone(b.s), d: `path("${b.d}")` } as CSSProperties} />
          ))}
          {at.lines.map((l) => l.fill && <path key={`f${l.s}`} className="chart-fill" style={tone(l.s)} d={l.fill} />)}
          {at.lines.map((l) => (
            <g key={l.s} style={tone(l.s)}>
              <path className="chart-stroke" data-status={data.series[l.s]!.status} data-s={l.s} d={l.d} />
              {l.dots.map((p) => (
                <circle key={p.i} className="chart-dot" cx={p.x} cy={p.y} r={font / 4} />
              ))}
              {on !== null && l.ys[on] !== null && <circle className="chart-dot is-on" cx={at.xs[on]} cy={l.ys[on]} r={font / 3} />}
            </g>
          ))}
          {at.marks.map((m) => (
            <text key={`${m.x}`} className="chart-mark" x={m.x} y={m.y} textAnchor="middle">
              {m.text}
            </text>
          ))}
          {at.ends?.map((e) => (
            <text key={e.s} className="chart-end" x={plot.x + plot.w + 4} y={e.y} dy="0.35em">
              {data.series[e.s]!.name}
              {data.series[e.s]!.status && <tspan className="chart-tick">, {data.series[e.s]!.status}</tspan>}
            </text>
          ))}
        </svg>
        {on !== null && <Readout data={data} row={on} x={at.xs[on]!} w={at.w} bar={bars} />}
        <span className="f-sr-only" aria-live="polite">
          {on !== null && [data.x.labels[on], ...data.series.map((s) => `${endName(s)} ${s.values[on] === null ? "no value" : sayAmount(s.values[on]!, data.unit)}`)].join(", ")}
        </span>
      </div>
      {n <= SPOKEN_ROWS && (
        <table className="f-sr-only">
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">{data.x.name}</th>
              {data.series.map((s) => (
                <th key={s.name} scope="col">
                  {endName(s)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.x.labels.map((l, i) => (
              <tr key={i}>
                <th scope="row">{l}</th>
                {data.series.map((s) => (
                  <td key={s.name}>{s.values[i] === null ? "" : sayAmount(s.values[i]!, data.unit)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Swatch({ s, bar }: { s: ChartSeries; bar: boolean }) {
  return (
    <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden>
      {bar ? <rect className="chart-bar" data-status={s.status} x="4" y="1" width="10" height="8" rx="1" /> : <path className="chart-stroke" data-status={s.status} d="M1 5L17 5" />}
    </svg>
  );
}

/** every series at one place: the value first, then whose it is */
function Readout({ data, row, x, w, bar }: { data: ChartPoints; row: number; x: number; w: number; bar: boolean }) {
  const total = data.type === "stacked" && data.series.length > 1 ? data.series.reduce((n, s) => n + (s.values[row] ?? 0), 0) : null;
  const side = x > w / 2;
  return (
    <div className="chart-readout" data-chart-readout style={side ? { right: w - x + 10 } : { left: x + 10 }} aria-hidden>
      <span className="chart-readout-at">{data.x.labels[row] || `Row ${row + 1}`}</span>
      {data.series.map((s, i) => (
        <span key={s.name} className="chart-readout-row" style={tone(i)}>
          <Swatch s={s} bar={bar} />
          <b>{s.values[row] === null ? "—" : sayAmount(s.values[row]!, data.unit)}</b>
          <span>{endName(s)}</span>
        </span>
      ))}
      {total !== null && (
        <span className="chart-readout-row">
          <i />
          <b>{sayAmount(total, data.unit)}</b>
          <span>in all</span>
        </span>
      )}
    </div>
  );
}
