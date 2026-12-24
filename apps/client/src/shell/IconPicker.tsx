/**
 * Icon and colour… on a grid in the side menu (2026-12-24): the line icons in their groups, a field that finds one, and
 * six quiet colours. It is this person's menu, never the board. A press sets it at once and leaves the picker open, so
 * a colour can follow; Escape, Done or a press outside closes it and puts the keyboard back on the row.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ICON_GROUPS, type IconName } from "../lib/gridIconPaths";
import { LineIcon } from "../lib/gridIcons";
import { TINTS, findIcons, iconForName, type GridMark, type Tint } from "../lib/gridMarksLogic";
import "./iconpicker.css";

const TINT_NAME: Record<Tint, string> = { blue: "Blue", teal: "Teal", green: "Green", amber: "Amber", rose: "Rose", slate: "Slate" };
const COLS = 8;

export function IconGrid({ name, mark, onSet }: { name: string; mark: GridMark; onSet(next: GridMark): void }) {
  const [q, setQ] = useState("");
  const groups = findIcons(ICON_GROUPS, q);
  const flat = groups.flatMap((g) => g.icons);
  const usual = iconForName(name);
  const now = mark.icon ?? usual;
  const box = useRef<HTMLDivElement>(null);
  const stop = now && flat.includes(now) ? now : flat[0];
  const pick = (icon: IconName) => onSet({ ...mark, icon });
  const walk = (e: React.KeyboardEvent) => {
    const from = flat.indexOf((e.target as HTMLElement).closest<HTMLElement>("[data-pick-icon]")?.dataset.pickIcon as IconName);
    if (from < 0) return;
    const to = { ArrowRight: from + 1, ArrowLeft: from - 1, ArrowDown: from + COLS, ArrowUp: from - COLS }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (flat[to]) box.current?.querySelector<HTMLElement>(`[data-pick-icon="${flat[to]}"]`)?.focus();
  };
  return (
    <>
      <div className="icon-tints" role="group" aria-label="Colour">
        <button type="button" className="icon-tint is-none" aria-pressed={!mark.tint} aria-label="No colour" data-tip="No colour" onClick={() => onSet({ ...mark, tint: undefined })} />
        {TINTS.map((t) => (
          <button key={t} type="button" className="icon-tint" data-tint={t} aria-pressed={mark.tint === t} aria-label={TINT_NAME[t]} data-tip={TINT_NAME[t]} onClick={() => onSet({ ...mark, tint: t })} />
        ))}
        <button type="button" className="f-pill icon-usual" disabled={!mark.icon && !mark.tint} onClick={() => onSet({})} data-tip="The icon its name suggests, no colour">
          Usual icon
        </button>
      </div>
      <input
        className="icon-find"
        value={q}
        placeholder="Find an icon"
        aria-label="Find an icon"
        autoFocus
        spellCheck={false}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && flat[0]) pick(flat[0]);
          else if (e.key === "ArrowDown") {
            e.preventDefault();
            box.current?.querySelector<HTMLElement>("[data-pick-icon]")?.focus();
          }
        }}
      />
      <div className="icon-groups" ref={box} onKeyDown={walk}>
        {groups.map((g) => (
          <div key={g.name} role="group" aria-label={g.name}>
            <div className="icon-group-name">{g.name}</div>
            <div className="icon-cells">
              {g.icons.map((i) => (
                <button key={i} type="button" className="icon-cell" data-pick-icon={i} aria-pressed={now === i} aria-label={i.replace(/-/g, " ")} data-tip={i.replace(/-/g, " ")} tabIndex={i === stop ? 0 : -1} onClick={() => pick(i)}>
                  <LineIcon name={i} size={18} tint={mark.tint} />
                </button>
              ))}
            </div>
          </div>
        ))}
        {!flat.length && <p className="icon-none">No icon for that. Try another word.</p>}
      </div>
    </>
  );
}

export function IconPicker({ name, mark, anchor, onSet, onClose }: { name: string; mark: GridMark; anchor: HTMLElement; onSet(next: GridMark): void; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const row = anchor.getBoundingClientRect();
    const me = ref.current!.getBoundingClientRect();
    const beside = row.right + 8;
    setAt({ left: Math.max(8, Math.min(beside, window.innerWidth - me.width - 8)), top: Math.max(8, Math.min(row.top - 8, window.innerHeight - me.height - 8)) });
  }, [anchor]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const done = () => {
      close.current();
      anchor.querySelector<HTMLElement>(".space-open")?.focus();
    };
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close.current();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      done();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [anchor]);
  return createPortal(
    <div ref={ref} className="icon-picker" role="dialog" aria-label={`Icon and colour for ${name}`} style={at ?? { left: 0, top: 0, visibility: "hidden" }} onKeyDown={(e) => e.stopPropagation()} data-icon-picker>
      <div className="icon-head">
        <span>{name}</span>
        <button type="button" className="f-pill" onClick={() => (onClose(), anchor.querySelector<HTMLElement>(".space-open")?.focus())}>
          Done
        </button>
      </div>
      <IconGrid name={name} mark={mark} onSet={onSet} />
    </div>,
    document.body,
  );
}
