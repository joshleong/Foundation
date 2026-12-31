/** A plugin's dials, drawn from what its script says they are (docs/plugins.md). The script never draws an interface. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { dialShown, isMadeArt, vectorArtFrom, VECTOR_SWATCHES, type MadeArt, type MadeRow, type MadeValue, type MadeValues, type PluginDial } from "@foundation/protocol";
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { workbook } from "../engine/workbook";
import { getState } from "../state/store";
import { activeBoard } from "../sync/board";
import { VectorFace } from "./VectorFace";
import { drawingAsHanded } from "./made";

export interface DialsProps {
  dials: readonly PluginDial[];
  values: MadeValues;
  off: boolean;
  /** `settled` when the hand has let go: only then is it written */
  onSet(id: string, v: MadeValue | null, settled: boolean): void;
  /** the dial a double press on the sheet asked for: "items.3.name" */
  open?: { dial: string; n: number } | null;
  /** what else a dial for shapes can take: what was copied, a file */
  art: ArtWays;
}
export interface ArtWays {
  /** this drawing's own card: it can't be given to itself */
  card: string;
  copied(): Promise<MadeArt | null>;
  file(f: File): Promise<MadeArt | null>;
}

export function Dials({ dials, values, off, onSet, open, art }: DialsProps) {
  const groups = useMemo(() => {
    const out: Array<{ name: string; dials: PluginDial[] }> = [];
    for (const d of dials) {
      const name = d.under ?? "";
      const g = out.find((x) => x.name === name);
      if (g) g.dials.push(d);
      else out.push({ name, dials: [d] });
    }
    return out;
  }, [dials]);
  const root = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(groups.slice(3).map((g) => g.name).filter(Boolean)));
  useEffect(() => {
    if (!open) return;
    const [dial, row, col] = open.dial.split(".");
    const at = groups.find((g) => g.dials.some((d) => d.id === dial));
    if (at) setFolded((f) => new Set([...f].filter((n) => n !== at.name)));
    // once its heading has opened
    const t = requestAnimationFrame(() => {
      const el = root.current?.querySelector<HTMLElement>(row === undefined ? `[data-dial="${dial}"] :is(input, textarea, button)` : `[data-dial="${dial}"] [data-row="${row}"] [data-col="${col ?? ""}"]`) ?? root.current?.querySelector<HTMLElement>(`[data-dial="${dial}"] :is(input, textarea, button)`);
      el?.focus();
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
      el?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(t);
  }, [open, groups]);

  return (
    <div ref={root} className="vector-dials">
      {groups.map((g) => {
        const shown = g.dials.filter((d) => dialShown(d, values, dials));
        if (!shown.length) return null;
        const body = shown.map((d) => <Dial key={d.id} d={d} v={values[d.id]} off={off} onSet={(v, settled) => onSet(d.id, v, settled)} art={art} />);
        if (!g.name) return <div key="" className="vector-dial-group">{body}</div>;
        const shut = folded.has(g.name);
        return (
          <section key={g.name}>
            <button type="button" className="vector-dial-head" aria-expanded={!shut} onClick={() => setFolded((f) => { const n = new Set(f); if (!n.delete(g.name)) n.add(g.name); return n; })}>
              <span>{g.name}</span>
              <i aria-hidden>{shut ? "▸" : "▾"}</i>
            </button>
            {!shut && <div className="vector-dial-group">{body}</div>}
          </section>
        );
      })}
    </div>
  );
}

type Set = (v: MadeValue | null, settled: boolean) => void;
/** seen while it changes, written once when the hand or the keyboard leaves it, and not at all when nothing changed */
function useHeld<T>(onSet: (v: T, settled: boolean) => void) {
  const held = useRef<{ v: T } | null>(null);
  return {
    to: (v: T) => ((held.current = { v }), onSet(v, false)),
    done: () => {
      const h = held.current;
      held.current = null;
      if (h) onSet(h.v, true);
    },
  };
}
function Dial({ d, v, off, onSet, art }: { d: PluginDial; v: MadeValue | undefined; off: boolean; onSet: Set; art: ArtWays }) {
  const tip = d.hint;
  const block = (children: ReactNode) => (
    <div className="vector-dial" data-dial={d.id} data-kind={d.kind}>
      <span className="vector-dial-name" data-tip={tip}>{d.name}</span>
      {children}
    </div>
  );
  switch (d.kind) {
    case "number":
      return <NumberDial d={d} v={typeof v === "number" ? v : d.value} off={off} onSet={onSet} />;
    case "toggle":
      return (
        <label className="vector-dial is-line" data-dial={d.id} data-tip={tip}>
          <span className="vector-dial-name">{d.name}</span>
          <input type="checkbox" role="switch" className="vector-switch" checked={v === true} disabled={off} onChange={(e) => onSet(e.target.checked, true)} />
        </label>
      );
    case "choice":
      return block(
        d.of.length <= 4 && d.of.every((o) => o.name.length <= 12) ? (
          <div className="vector-seg" role="radiogroup" aria-label={d.name}>
            {d.of.map((o) => <button key={o.id} type="button" role="radio" aria-checked={v === o.id} disabled={off} onClick={() => onSet(o.id, true)}>{o.name}</button>)}
          </div>
        ) : (
          <button type="button" className="vector-choice" aria-haspopup="menu" aria-label={`${d.name}: ${d.of.find((o) => o.id === v)?.name ?? ""}`} disabled={off} onClick={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            openContextMenu(b.left, b.bottom + 4, d.of.map((o) => ({ label: o.name, icon: o.id === v ? "✓" : "", action: () => onSet(o.id, true) })), { kind: d.name, el: e.currentTarget });
          }}>{d.of.find((o) => o.id === v)?.name} <i aria-hidden>▾</i></button>
        ),
      );
    case "picks": {
      const on = (v as string[] | undefined) ?? [];
      return block(
        <div className="vector-picks">
          {d.of.map((o) => <button key={o.id} type="button" aria-pressed={on.includes(o.id)} disabled={off} onClick={() => onSet(on.includes(o.id) ? on.filter((x) => x !== o.id) : [...on, o.id], true)}>{o.name}</button>)}
        </div>,
      );
    }
    case "color":
      return (
        <div className="vector-dial is-line" data-dial={d.id}>
          <span className="vector-dial-name" data-tip={tip}>{d.name}</span>
          <Ink name={d.name} value={String(v ?? d.value)} off={off} onSet={onSet} />
        </div>
      );
    case "colors": {
      const list = (v as string[] | undefined) ?? d.value;
      return block(
        <div className="vector-inks">
          {list.map((c, i) => (
            <span key={i} className="vector-ink-one">
              <Ink name={`${d.name} ${i + 1}`} value={c} off={off} bare onSet={(x, s) => onSet(list.map((y, k) => (k === i ? x : y)), s)} />
              {!off && list.length > 1 && <button type="button" className="vector-ink-x" aria-label={`Take ${d.name.toLowerCase()} ${i + 1} away`} onClick={() => onSet(list.filter((_, k) => k !== i), true)}>×</button>}
            </span>
          ))}
          {!off && list.length < d.most && <button type="button" className="vector-ink-add" aria-label={`Another for ${d.name.toLowerCase()}`} onClick={() => onSet([...list, VECTOR_SWATCHES.find((c) => !list.includes(c)) ?? VECTOR_SWATCHES[0]], true)}>+</button>}
        </div>,
      );
    }
    case "text":
      return block(<Said name={d.name} value={String(v ?? "")} lines={d.lines} off={off} onSet={onSet} />);
    case "seed":
      return (
        <div className="vector-dial is-line" data-dial={d.id}>
          <span className="vector-dial-name" data-tip={tip}>{d.name}</span>
          <button type="button" className="f-pill" disabled={off} onClick={() => onSet(1 + Math.floor(Math.random() * 99_999), true)}>Shuffle</button>
        </div>
      );
    case "rows":
      return block(<Rows d={d} v={v} off={off} onSet={onSet} />);
    case "art":
      return block(<ArtDial v={isMadeArt(v) ? v : null} off={off} onSet={onSet} ways={art} />);
  }
}

function NumberDial({ d, v, off, onSet }: { d: Extract<PluginDial, { kind: "number" }>; v: number; off: boolean; onSet: Set }) {
  const slide = useHeld<number>(onSet);
  const places = Math.max(0, Math.min(3, (String(d.step).split(".")[1] ?? "").length));
  const shown = String(Number(v.toFixed(places)));
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const send = () => {
    const n = Number(text.replace(",", "."));
    if (!text.trim() || !Number.isFinite(n)) return setText(shown);
    const to = Math.min(d.max, Math.max(d.min, n));
    setText(String(Number(to.toFixed(places))));
    if (to !== v) onSet(to, true);
  };
  return (
    <div className="vector-dial" data-dial={d.id} data-kind="number">
      <span className="vector-dial-top">
        <span className="vector-dial-name" data-tip={d.hint}>{d.name}</span>
        <label className="vector-dial-num">
          <input aria-label={d.name} inputMode="decimal" value={text} disabled={off} onChange={(e) => setText(e.target.value)} onBlur={send} onKeyDown={(e) => e.key === "Enter" && send()} />
          {d.unit && <span>{d.unit}</span>}
        </label>
      </span>
      <input type="range" className="vector-range" aria-label={`${d.name}, slider`} min={d.min} max={d.max} step={d.step} value={v} disabled={off}
        onChange={(e) => slide.to(Number(e.target.value))} onPointerUp={slide.done} onKeyUp={slide.done} onBlur={slide.done} />
    </div>
  );
}

function Ink({ name, value, off, bare, onSet }: { name: string; value: string; off: boolean; bare?: boolean; onSet(v: string, settled: boolean): void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const picked = useHeld<string>(onSet);
  const send = (s: string) => {
    const hex = /^#?([\da-f]{6}|[\da-f]{3})$/i.exec(s.trim())?.[1];
    if (!hex) return setText(value);
    onSet(`#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`.toLowerCase(), true);
  };
  return (
    <span className={`vector-ink${bare ? " is-bare" : ""}`}>
      {/* the system's picker fires as it is dragged: seen at once, written when it is put away */}
      <input type="color" aria-label={`${name}, picked`} value={value} disabled={off} onChange={(e) => picked.to(e.target.value)} onBlur={picked.done} />
      {!bare && <input className="vector-hex" aria-label={name} value={text} disabled={off} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && send(text)} onKeyDown={(e) => e.key === "Enter" && send(text)} />}
    </span>
  );
}

function Said({ name, value, lines, off, onSet, ...more }: { name: string; value: string; lines: number; off: boolean; onSet: Set; "data-col"?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const held = useHeld<string>(onSet);
  const props = { "aria-label": name, value: text, disabled: off, className: "vector-said", ...more, onBlur: held.done };
  return lines > 1 ? (
    <textarea {...props} rows={lines} onChange={(e) => (setText(e.target.value), held.to(e.target.value))} />
  ) : (
    <input {...props} onChange={(e) => (setText(e.target.value), held.to(e.target.value))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
  );
}

function Rows({ d, v, off, onSet }: { d: Extract<PluginDial, { kind: "rows" }>; v: MadeValue | undefined; off: boolean; onSet: Set }) {
  const table = v && typeof v === "object" && !Array.isArray(v) && "table" in v ? v.table : null;
  const rows = Array.isArray(v) ? (v as MadeRow[]) : [];
  // the column with the longest words has a line to itself
  const long = useMemo(() => {
    const mean = (id: string) => (rows.length ? rows.reduce((n, r) => n + (r[id]?.length ?? 0), 0) / rows.length : 0);
    const most = d.of.reduce((a, c) => (mean(c.id) > mean(a.id) ? c : a), d.of[0]!);
    return d.of.length > 2 && mean(most.id) > 12 ? most.id : null;
  }, [rows, d.of]);
  const tables = () => Object.values(getState().tables);
  const fromTable = (e: React.MouseEvent<HTMLElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const list = tables();
    openContextMenu(b.left, b.bottom + 4, list.length ? list.map((t): MenuItem => ({ icon: "⊞", label: t.name, action: () => onSet({ table: t.id }, true) })) : [{ label: "No tables on this grid yet", disabled: true }], { kind: "Read a table", el: e.currentTarget });
  };
  if (table) {
    const t = workbook.getTable(table);
    return (
      <div className="vector-from">
        <span>{t ? <>Reads <b>{t.name}</b></> : "The table it read isn't on this grid"}</span>
        {!off && <div className="vector-acts">
          {t && <button type="button" className="f-pill" onClick={() => onSet({ table }, true)}>Read again</button>}
          <button type="button" className="f-pill" onClick={(e) => fromTable(e)}>Another table</button>
          <button type="button" className="f-pill" onClick={() => onSet(d.value, true)}>Type them here</button>
        </div>}
      </div>
    );
  }
  const put = (i: number, r: MadeRow | null, settled = true) => onSet(r ? rows.map((x, k) => (k === i ? r : x)) : rows.filter((_, k) => k !== i), settled);
  const swap = (i: number, by: number) => {
    const to = i + by;
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    [next[i], next[to]] = [next[to]!, next[i]!];
    onSet(next, true);
  };
  return (
    <div className="vector-lines">
      {rows.map((r, i) => (
        <div key={i} className="vector-line" data-row={i}>
          <div className="vector-line-cells">
            {d.of.map((c) => <Cell key={c.id} wide={c.id === long} name={c.name} id={c.id} value={r[c.id] ?? ""} off={off} onSet={(x, settled) => put(i, { ...r, [c.id]: x }, settled)} />)}
          </div>
          {!off && (
            <div className="vector-line-acts">
              <button type="button" aria-label={`Line ${i + 1} up`} disabled={!i} onClick={() => swap(i, -1)}>↑</button>
              <button type="button" aria-label={`Line ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => swap(i, 1)}>↓</button>
              <button type="button" aria-label={`Remove line ${i + 1}`} onClick={() => put(i, null)}>×</button>
            </div>
          )}
        </div>
      ))}
      {!off && (
        <div className="vector-acts">
          <button type="button" className="f-pill" onClick={() => onSet([...rows, Object.fromEntries(d.of.map((c) => [c.id, ""]))], true)}>Add a line</button>
          <button type="button" className="f-pill" onClick={fromTable}>From a table…</button>
        </div>
      )}
    </div>
  );
}
function Cell({ name, id, value, off, wide, onSet }: { wide: boolean; name: string; id: string; value: string; off: boolean; onSet(v: string, settled: boolean): void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const held = useHeld<string>(onSet);
  return <input data-col={id} data-wide={wide || undefined} aria-label={name} placeholder={name} value={text} disabled={off} onChange={(e) => (setText(e.target.value), held.to(e.target.value))} onBlur={held.done} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}

/** shapes or a picture for the plugin: a drawing of this grid, what was copied, a file */
function ArtDial({ v, off, onSet, ways }: { v: MadeArt | null; off: boolean; onSet: Set; ways: ArtWays }) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const take = async (p: Promise<MadeArt | null> | MadeArt | null) => {
    setBusy(true);
    const got = await p;
    setBusy(false);
    if (got) onSet(got, true);
  };
  const shown = useMemo(() => {
    if (!v) return null;
    if ("nodes" in v) return { nodes: v.nodes, w: v.w, h: v.h, name: "Shapes" };
    if ("src" in v) return { nodes: [{ id: "p", type: "image" as const, at: 0, x: 0, y: 0, w: v.w, h: v.h, fills: [{ kind: "image" as const, src: v.src, fit: "contain" as const }] }], w: v.w, h: v.h, name: "A picture" };
    const card = getState().panels[v.card];
    const h = card?.panel === "vector" ? drawingAsHanded(activeBoard()?.vectorNodes(v.card) ?? [], vectorArtFrom(card.art)) : null;
    return h ? { ...h, name: card!.name } : { nodes: [], w: 1, h: 1, name: "It isn't on this grid any more" };
  }, [v]);
  const menu = (e: React.MouseEvent<HTMLElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const drawings = Object.values(getState().panels).filter((p) => p.panel === "vector" && p.id !== ways.card);
    openContextMenu(b.left, b.bottom + 4, [
      { icon: "⎘", label: "What was copied", hint: "Shapes, a drawing or a picture copied here or on the grid", action: () => void take(ways.copied()) },
      { icon: "⇪", label: "A file…", action: () => picker.current?.click() },
      ...(v ? [{ icon: "✕", label: "Nothing", action: () => onSet(null, true) } satisfies MenuItem] : []),
      ...(drawings.length ? [{ divider: true } as MenuItem, { heading: "Drawings on this grid" } as MenuItem, ...drawings.slice(0, 40).map((p): MenuItem => ({ icon: "✎", label: p.name, action: () => onSet({ card: p.id }, true) }))] : []),
    ], { kind: "Take", el: e.currentTarget });
  };
  return (
    <div className="vector-slot" data-over={over || undefined}
      onDragOver={(e) => { if (off || !e.dataTransfer.types.includes("Files")) return; e.preventDefault(); e.stopPropagation(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); const f = e.dataTransfer.files[0]; if (off || !f) return; e.preventDefault(); e.stopPropagation(); void take(ways.file(f)); }}>
      <button type="button" className="vector-slot-face" disabled={off} aria-haspopup="menu" onClick={menu}>
        {busy ? "Reading…" : shown ? <>{shown.nodes.length > 0 && <VectorFace nodes={shown.nodes} art={shown} width={56} height={40} />}<span>{shown.name}</span></> : <span>Drop shapes or a picture, or press</span>}
      </button>
      <input ref={picker} type="file" accept="image/*,.svg" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void take(ways.file(f)); }} />
    </div>
  );
}
