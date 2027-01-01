/**
 * The tools over the full-size sheet: one line, in the groups a spreadsheet has, and what doesn't fit waits under More
 * (components/FormatRow.tsx). A press acts on the picked cells.
 */
import { blockHas, CELL_CURRENCIES, CELL_SIZES, cellFormatAt, MAX_DP, readFreeze, type CellAlign, type CellFormatPatch, type CellNum, type CellValign, type EdgeKind } from "@foundation/protocol";
import { FormatRow, type FormatItem } from "../components/FormatRow";
import { openContextMenu } from "../components/ContextMenu";
import { MenuGlyph, type MenuMark } from "../components/menuGlyphs";
import { AlignGlyph, BorderGlyph, ClearGlyph, CLEAR_LOOK, ColourPicker, NumberPicker, WrapGlyph } from "../components/TableFormatBar";
import { colToName } from "../engine/formula";
import { keys } from "../lib/keys";
import { clearTableFilters, hasHeaderRow, setCellBorders, setTableFreeze, type TableMeta } from "../state/store";
import { useGridSteps } from "./useGridSteps";
import { rangeA1, type Pos, type Range } from "./sheetOps";

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Glyph = ({ d }: { d: string }) => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden {...line}>
    <path d={d} />
  </svg>
);
const Down = () => (
  <svg className="sheet-down" width="8" height="8" viewBox="0 0 8 8" aria-hidden {...line}>
    <path d="M1.5 3L4 5.5 6.5 3" />
  </svg>
);

const VALIGN_D: Record<CellValign | "middle", string> = {
  top: "M2 2h10M7 12V5M4.6 7.2L7 4.8l2.4 2.4",
  middle: "M2 7h10M7 1.4v3.2M5.6 3.4L7 4.8l1.4-1.4M7 12.6V9.4M5.6 10.6L7 9.2l1.4 1.4",
  bottom: "M2 12h10M7 2v7M4.6 6.8L7 9.2l2.4-2.4",
};
const EDGES: Array<[EdgeKind, string]> = [["all", "Every side"], ["outline", "Round the outside"], ["top", "Top"], ["bottom", "Bottom"], ["left", "Left"], ["right", "Right"], ["none", "No borders"]];
const TOTALS: Array<[string, string]> = [["SUM", "Sum"], ["AVERAGE", "Average"], ["COUNT", "How many numbers"], ["MAX", "Largest"], ["MIN", "Smallest"]];

export function SheetRibbon({ table, sel, anchor, painting, rulesOpen, onPaint, onStep, onFormat, ready, onMerge, onRules, onFilter, onSort, onTotal }: {
  table: TableMeta;
  sel: Range;
  anchor: Pos;
  painting: boolean;
  rulesOpen: boolean;
  onPaint(): void;
  onStep(way: "undo" | "redo"): void;
  onFormat(patch: CellFormatPatch): void;
  /** makes room for what is picked past the table's edge; false when there is none */
  ready(): boolean;
  onMerge(x: number, y: number): void;
  onRules(): void;
  onFilter(el: Element): void;
  onSort(dir: "asc" | "desc"): void;
  onTotal(fn: string): void;
}) {
  const steps = useGridSteps();
  const f = cellFormatAt(table.cellFormat, anchor.c, anchor.r);
  /** a whole block is asked only while it is a size a person reads; a larger one answers from its first cell */
  const small = (sel.c1 - sel.c0 + 1) * (sel.r1 - sel.r0 + 1) <= 4000;
  const has = (key: "bold" | "italic" | "underline" | "strike" | "wrap" | "align" | "valign" | "num", v: unknown = true) => (small ? blockHas(table.cellFormat, sel, key, v) : f[key] === v);
  const btn = (key: string, label: string, node: React.ReactNode, press: (el: HTMLElement) => void, o: { on?: boolean; kbd?: string; off?: boolean; menu?: boolean; wide?: boolean; data?: Record<string, string> } = {}): FormatItem => ({
    key,
    node: (
      <button
        type="button"
        className={`rich-btn${o.on ? " is-on" : ""}${o.wide ? " sheet-tool-wide" : ""}`}
        aria-label={label}
        aria-pressed={o.menu ? undefined : !!o.on}
        aria-haspopup={o.menu ? "menu" : undefined}
        data-tip={label}
        data-kbd={o.kbd ? keys(o.kbd) : undefined}
        disabled={o.off}
        data-sheet-tool={key}
        {...o.data}
        onClick={(e) => press(e.currentTarget)}
      >
        {node}
        {o.menu && <Down />}
      </button>
    ),
  });
  const mark = (m: MenuMark) => <MenuGlyph mark={m} />;
  const under = (el: HTMLElement): [number, number] => [el.getBoundingClientRect().left, el.getBoundingClientRect().bottom + 4];
  const sep = (n: number): FormatItem => ({ key: `sep${n}`, sep: true, node: <span className="rich-sep" /> });
  const toggle = (key: "bold" | "italic" | "underline" | "strike" | "wrap", label: string, node: React.ReactNode, kbd?: string) => btn(key, label, node, () => onFormat({ [key]: has(key) ? null : true }), { on: has(key), kbd, data: { "data-fmt": key } });
  const num = (n: CellNum, label: string, glyph: string) => btn(`num-${n}`, label, <span className="fmt-num-mark">{glyph}</span>, () => onFormat(has("num", n) ? { num: null, dp: null, cur: null } : { num: n }), { on: has("num", n) });
  const shownDp = f.dp ?? (f.num === "percent" || f.num === undefined || f.num === "plain" ? 0 : 2);
  const places = (by: number) => onFormat({ dp: Math.max(0, Math.min(MAX_DP, shownDp + by)), ...(f.num && f.num !== "plain" && f.num !== "date" ? {} : { num: "number" }) });
  const frozen = readFreeze(table.freeze) ?? { rows: hasHeaderRow(table) ? 1 : 0, cols: 0 };
  const col = colToName(Math.min(anchor.c, table.cols - 1));

  const items: FormatItem[] = [
    btn("undo", "Undo", <Glyph d="M4.6 2.4L2 5l2.6 2.6M2.4 5h5.8a3.3 3.3 0 0 1 0 6.6H5" />, () => onStep("undo"), { kbd: "mod+Z", off: !steps.undo }),
    btn("redo", "Redo", <Glyph d="M9.4 2.4L12 5 9.4 7.6M11.6 5H5.8a3.3 3.3 0 0 0 0 6.6H9" />, () => onStep("redo"), { kbd: "mod+shift+Z", off: !steps.redo }),
    btn("paint", "Copy this look onto other cells", mark("paint"), onPaint, { on: painting }),
    sep(1),
    { key: "number", node: <NumberPicker now={f.num ?? "plain"} onPick={(n) => onFormat(n === "plain" ? { num: null, dp: null, cur: null } : { num: n })} /> },
    btn("currency", "Money", <span className="fmt-num-mark">$</span>, (el) =>
      openContextMenu(...under(el), [
        { heading: "Show as money" },
        ...CELL_CURRENCIES.map((c) => ({ tiles: "money", icon: (0).toLocaleString(undefined, { style: "currency", currency: c, currencyDisplay: "narrowSymbol" }).replace(/[\d.,\s]/g, ""), label: c, on: f.num === "currency" && (f.cur ?? "USD") === c, action: () => onFormat({ num: "currency", cur: c }) })),
      ]), { menu: true, on: has("num", "currency") }),
    num("percent", "Percent", "%"),
    btn("less", "Fewer decimals", <span className="fmt-num-mark">.0</span>, () => places(-1), { off: f.dp === 0 }),
    btn("more", "More decimals", <span className="fmt-num-mark">.00</span>, () => places(1), { off: f.dp === MAX_DP }),
    sep(2),
    btn("size", `Size of the words: ${f.size ?? 13}`, <span className="fmt-num-mark">{f.size ?? 13}</span>, (el) => openContextMenu(...under(el), CELL_SIZES.map((s) => ({ tiles: "size", icon: "", label: String(s), on: (f.size ?? 13) === s, action: () => onFormat({ size: s === 13 ? null : s }) }))), { menu: true }),
    toggle("bold", "Bold", <b>B</b>, "mod+B"),
    toggle("italic", "Italic", <i>I</i>, "mod+I"),
    toggle("underline", "Underline", <u>U</u>, "mod+U"),
    toggle("strike", "Strike through", <s>S</s>),
    { key: "colour", node: <ColourPicker ink={f.ink} fill={f.fill} onPatch={onFormat} /> },
    btn("borders", "Borders", <BorderGlyph />, (el) => openContextMenu(...under(el), EDGES.map(([k, label]) => ({ label, action: () => void (ready() && setCellBorders(table.id, sel, k)) }))), { menu: true, data: { "data-fmt": "border" } }),
    sep(3),
    ...(["left", "center", "right"] as CellAlign[]).map((a) => btn(a, a === "center" ? "Centre" : `Align ${a}`, <AlignGlyph to={a} />, () => onFormat({ align: has("align", a) ? null : a }), { on: has("align", a), data: { "data-fmt-align": a } })),
    btn("valign", "Top, middle or bottom", <Glyph d={VALIGN_D[f.valign ?? "middle"]} />, (el) =>
      openContextMenu(...under(el), ([["top", "Top"], [null, "Middle"], ["bottom", "Bottom"]] as const).map(([v, label]) => ({ label, on: (f.valign ?? null) === v, action: () => onFormat({ valign: v }) }))), { menu: true }),
    toggle("wrap", "Wrap the words in the cell", <WrapGlyph />),
    btn("merge", "Merge cells", mark("merge"), (el) => onMerge(...under(el)), { menu: true }),
    sep(4),
    btn("rules", "Conditional formatting", <>{mark("rules")}<span className="sheet-tool-word">Rules</span></>, onRules, { on: rulesOpen, wide: true }),
    btn("sort", "Sort and filter", mark("sort"), (el) =>
      openContextMenu(...under(el), [
        { heading: `Column ${col}` },
        { icon: "↓", label: "Smallest first, A to Z", action: () => onSort("asc") },
        { icon: "↑", label: "Largest first, Z to A", action: () => onSort("desc") },
        { icon: "⏷", label: "Filter…", on: !!table.filters?.[anchor.c], action: () => onFilter(el) },
        ...(table.filters?.some(Boolean) ? [{ icon: "◌", label: "Show every row", action: () => clearTableFilters(table.id) }] : []),
      ]), { menu: true, on: !!table.filters?.some(Boolean) }),
    btn("freeze", "Keep rows and columns in view", mark("freeze"), (el) => {
      const r = Math.min(anchor.r, table.rows - 1);
      const c = Math.min(anchor.c, table.cols - 1);
      const is = (rows: number, cols: number) => frozen.rows === rows && frozen.cols === cols;
      openContextMenu(...under(el), [
        { heading: "Keep in view" },
        { label: "The first row", on: is(1, 0), action: () => setTableFreeze(table.id, { rows: 1, cols: 0 }) },
        { label: "The first column", on: is(0, 1), action: () => setTableFreeze(table.id, { rows: 0, cols: 1 }) },
        { label: "Both", on: is(1, 1), action: () => setTableFreeze(table.id, { rows: 1, cols: 1 }) },
        { label: `Everything above and left of ${rangeA1({ c0: c, c1: c, r0: r, r1: r })}`, disabled: !r && !c, action: () => setTableFreeze(table.id, { rows: r, cols: c }) },
        { divider: true },
        { label: "Nothing", on: is(0, 0), action: () => setTableFreeze(table.id, { rows: 0, cols: 0 }) },
      ]);
    }, { menu: true }),
    btn("total", "Totals", <span className="fmt-num-mark">Σ</span>, (el) => openContextMenu(...under(el), TOTALS.map(([fn, label]) => ({ label, hint: fn === "SUM" ? keys("alt+=") : undefined, action: () => onTotal(fn) }))), { menu: true }),
    btn("clear", "Clear the formatting; the words stay", <ClearGlyph />, () => onFormat(CLEAR_LOOK), { data: { "data-fmt": "clear" } }),
  ];
  return (
    <div className="rich-bar-slot table-fmt-slot sheet-ribbon">
      <FormatRow items={items} table />
    </div>
  );
}
