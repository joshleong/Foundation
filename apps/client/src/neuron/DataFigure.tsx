/**
 * What a node carries, drawn as an instrument draws its reading (DESIGN.md, wires row 12s; 2026-12-11, Josh: "the
 * cards and data types should use the illustrative diagramatic style … be very thoughtful of creating illustrations or
 * line drawings for the types"). One line drawing per kind of data, as a weather face draws wind, sunrise or UV:
 *
 *   rows      a ledger: ruled lines, a dot where each column crosses, one cell marked
 *   text      a page of words, its first line indented by a full stop
 *   tree      a structured value: one root fanning out to its keys
 *   files     a pile: ellipses stacked over a base, one on top
 *   gauge     a number or a signal: a dial, its ticks and its needle
 *   system    a company system: a compass, the needle on a disc
 *   place     a map: a target, crosshairs and a pin
 *   time      a time or a trigger: the sun on a horizon, its reflection under it
 *   page      an app or a page: a window, its bar, what it shows
 *   program   another program, over MCP: a socket and its plug
 *
 * A real node's drawing holds one filled disc; a potential one's lines are dotted and its disc hollow: what is and what
 * could be, told apart before a word is read. Ink is `currentColor`.
 */

export type Figure = "rows" | "text" | "tree" | "files" | "gauge" | "system" | "place" | "time" | "page" | "program";

/** which drawing a type of data gets */
export function figureOf(type: string | undefined): Figure {
  const t = (type ?? "").toLowerCase();
  if (/^(table|data|rows|csv|list|records?|sheet)$/.test(t)) return "rows";
  if (/^(text|markdown|md|string|message|note|brief)$/.test(t)) return "text";
  if (/^(image|media|file|video|audio|blob|picture|pictures|pdf|stl|cad|model|character|pile)$/.test(t)) return "files";
  if (/^(number|signal|bool|boolean|decision|metric|count)$/.test(t)) return "gauge";
  if (/^(time|date|timer|event|trigger|schedule)$/.test(t)) return "time";
  if (/^(geo|map|place|location|address)$/.test(t)) return "place";
  if (/^(page|app|html|link|url|web)$/.test(t)) return "page";
  if (/^(mcp|program|programs|tool|tools)$/.test(t)) return "program";
  if (/^(bom|outside|connector|system|api)$/.test(t)) return "system";
  return "tree";
}

const TICKS = Array.from({ length: 11 }, (_, i) => {
  const a = Math.PI - (i * Math.PI) / 10;
  const r0 = i % 5 === 0 ? 15 : 18;
  return `M${(32 + Math.cos(a) * r0).toFixed(2)} ${(44 - Math.sin(a) * r0).toFixed(2)}L${(32 + Math.cos(a) * 21).toFixed(2)} ${(44 - Math.sin(a) * 21).toFixed(2)}`;
}).join("");

export function DataFigure({ type, real, className }: { type: string | undefined; real: boolean; className?: string }) {
  const kind = figureOf(type);
  const dots = real ? {} : { strokeDasharray: "0.1 3.2" };
  const line = { fill: "none", stroke: "currentColor", strokeWidth: real ? 1.3 : 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, ...dots };
  const thin = { ...line, strokeWidth: real ? 0.85 : 1.4, opacity: real ? 0.6 : 0.7 };
  const disc = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} className="neuron-figure-disc" fill={real ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.3} {...dots} />;
  const pt = (cx: number, cy: number, r = 1.5) => <circle cx={cx} cy={cy} r={r} fill="currentColor" opacity={real ? 1 : 0.6} />;
  return (
    <svg className={className} viewBox="0 0 64 64" width="64" height="64" aria-hidden data-figure={kind} data-figure-real={real}>
      {kind === "rows" && (
        <>
          <path {...line} d="M6 14H58" />
          <path {...thin} d="M6 26H58M6 38H58M6 50H58M24 14V50M42 14V50" />
          {[26, 38, 50].flatMap((y) => [24, 42].map((x) => <g key={`${x}${y}`}>{pt(x, y, 1.3)}</g>))}
          {disc(50, 32, 4.5)}
        </>
      )}
      {kind === "text" && (
        <>
          <path {...line} d="M20 16H58" />
          <path {...thin} d="M6 26H58M6 36H54M6 46H58M6 56H34" />
          {disc(10, 16, 4)}
        </>
      )}
      {kind === "tree" && (
        <>
          <path {...line} d="M11 32C32 32 32 10 56 10M11 32H56M11 32C32 32 32 54 56 54" />
          <path {...thin} d="M11 32C32 32 32 21 56 21M11 32C32 32 32 43 56 43" />
          {[10, 21, 32, 43, 54].map((y) => <g key={y}>{pt(56, y, 1.8)}</g>)}
          {disc(11, 32, 4.5)}
        </>
      )}
      {kind === "files" && (
        <>
          <ellipse {...line} cx={32} cy={54} rx={24} ry={5} />
          <ellipse {...thin} cx={32} cy={46} rx={22} ry={5} />
          <ellipse {...thin} cx={32} cy={38} rx={20} ry={5} />
          <ellipse {...thin} cx={32} cy={30} rx={18} ry={5} />
          <path {...thin} d="M8 54V46M56 54V46" />
          {disc(32, 15, 5)}
        </>
      )}
      {kind === "gauge" && (
        <>
          <path {...line} d="M11 44A21 21 0 0 1 53 44M4 44H60" />
          <path {...thin} d={TICKS} />
          <path {...line} d="M32 44L21 25" />
          <path {...thin} d="M18 52H46M24 57H40" />
          {disc(32, 44, 3.5)}
        </>
      )}
      {kind === "system" && (
        <>
          <circle {...line} cx={32} cy={34} r={23} />
          <path d="M32 5.5L34.5 10H29.5Z" fill="currentColor" />
          {disc(32, 34, 14)}
          <path d="M32 24V44M28.5 40.5L32 44L35.5 40.5" fill="none" stroke={real ? "var(--color-room-shade)" : "currentColor"} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === "place" && (
        <>
          <circle {...line} cx={32} cy={32} r={24} />
          <circle {...thin} cx={32} cy={32} r={15} />
          <circle {...thin} cx={32} cy={32} r={6} />
          <path {...thin} d="M32 4V14M32 50V60M4 32H14M50 32H60" />
          {disc(41, 23, 4)}
        </>
      )}
      {kind === "time" && (
        <>
          <path {...thin} d="M10 40A22 22 0 0 1 54 40" />
          <path {...line} d="M16 40A16 16 0 0 1 48 40M4 40H60M32 33V20M27.5 24.5L32 20L36.5 24.5" />
          <path {...thin} d="M14 47H50M21 53H43M28 59H36" />
          {disc(32, 40, 2.5)}
        </>
      )}
      {kind === "page" && (
        <>
          <rect {...line} x={5} y={10} width={54} height={44} rx={6} />
          <path {...thin} d="M5 20H59M30 34H52M30 42H46" />
          {pt(11, 15, 1.4)}
          {pt(16, 15, 1.4)}
          {pt(21, 15, 1.4)}
          {disc(18, 37, 6)}
        </>
      )}
      {kind === "program" && (
        <>
          <circle {...thin} cx={32} cy={32} r={24} />
          <path {...line} d="M4 32H20M44 32H60M26 22V42M38 22V42" />
          <path {...thin} d="M20 26H26M20 38H26M38 26H44M38 38H44" />
          {disc(32, 32, 3.5)}
        </>
      )}
    </svg>
  );
}
