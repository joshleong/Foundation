/**
 * What a node carries, as one icon (DESIGN.md, wires row 12s; 2026-12-12, Josh: "do another pass on the icongraphy").
 * One family: a 24-unit glyph drawn in 1.5 strokes with round ends, inside a ring, white on the room:
 *
 *   rows      a table: a frame, its header rule and a column rule
 *   text      a paragraph, its last line short
 *   tree      a structured value: a root branching to three keys
 *   files     files: one sheet on another, its corner folded
 *   gauge     a number or a signal: a dial and its needle
 *   system    a company system: a database drum
 *   place     a place: a map pin
 *   time      a time or a trigger: a clock
 *   page      an app or a page: a browser window
 *   program   another program, over MCP: a plug
 *
 * The ring says what kind of node it is, as the road's start and stop do: solid where the connection is real, dotted where
 * it only could be (and the glyph a step quieter). Ink is `currentColor`.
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

const GLYPH: Record<Figure, React.ReactNode> = {
  rows: <path d="M5 5H19A2 2 0 0 1 21 7V17A2 2 0 0 1 19 19H5A2 2 0 0 1 3 17V7A2 2 0 0 1 5 5ZM3 10H21M3 14.5H21M10 10V19" />,
  text: <path d="M4 6H20M4 10.5H20M4 15H20M4 19.5H13" />,
  tree: (
    <>
      <circle cx={5.5} cy={12} r={2} />
      <path d="M7.5 12H11M11 12C14 12 13.5 5.5 17 5.5M11 12H17M11 12C14 12 13.5 18.5 17 18.5" />
      <circle cx={19} cy={5.5} r={1.5} />
      <circle cx={19} cy={12} r={1.5} />
      <circle cx={19} cy={18.5} r={1.5} />
    </>
  ),
  files: <path d="M9 3.5H15L19.5 8V17.5M5 7.5H11.5L15 11V20.5H5ZM11.5 7.5V11H15" />,
  gauge: <path d="M4.5 17A7.5 7.5 0 0 1 19.5 17M12 17L16 10.5M3 17H6M18 17H21M12 17.01" />,
  system: <path d="M5 6.5C5 5.1 8.1 4 12 4S19 5.1 19 6.5 15.9 9 12 9 5 7.9 5 6.5ZM5 6.5V17.5C5 18.9 8.1 20 12 20S19 18.9 19 17.5V6.5M5 12C5 13.4 8.1 14.5 12 14.5S19 13.4 19 12" />,
  place: (
    <>
      <path d="M12 21S18.5 14.9 18.5 10A6.5 6.5 0 0 0 5.5 10C5.5 14.9 12 21 12 21Z" />
      <circle cx={12} cy={10} r={2.2} />
    </>
  ),
  time: (
    <>
      <circle cx={12} cy={12} r={8.5} />
      <path d="M12 7.5V12L15 14" />
    </>
  ),
  page: <path d="M5 4.5H19A2 2 0 0 1 21 6.5V17.5A2 2 0 0 1 19 19.5H5A2 2 0 0 1 3 17.5V6.5A2 2 0 0 1 5 4.5ZM3 9H21M6 6.75H6.01M8.5 6.75H8.51M7 13H13M7 16H11" />,
  program: <path d="M9 3V7.5M15 3V7.5M6 7.5H18V11A6 6 0 0 1 6 11ZM12 17V21" />,
};

export function DataFigure({ type, real, className }: { type: string | undefined; real: boolean; className?: string }) {
  const kind = figureOf(type);
  return (
    <svg className={className} viewBox="0 0 40 40" width="40" height="40" aria-hidden data-figure={kind} data-figure-real={real}>
      <circle className="neuron-figure-ring" cx={20} cy={20} r={19} fill="none" stroke="currentColor" strokeWidth={1} strokeDasharray={real ? undefined : "0.1 3.4"} strokeLinecap="round" opacity={real ? 0.5 : 0.8} />
      <g transform="translate(8 8)" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" opacity={real ? 1 : 0.7}>
        {GLYPH[kind]}
      </g>
    </svg>
  );
}
