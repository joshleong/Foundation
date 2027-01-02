/**
 * What the checklists on the grid say about a CAD card's parts (2026-12-31, Josh: the model should be "harnessed by
 * things like the UL system that … applies the rules"). A checklist names its model and the column that names the parts
 * (protocol `ChecklistDoc.model`); here the model asks back: every checklist that names this card, each rule and test
 * run on the rows as they stand, a part at its worst. Nothing is kept: a cell changed in the parts table is another
 * tone here a moment later, and the server works out the same for an agent (server checklists.ts `rulesOnModel`).
 */
import { useEffect, useMemo, useState } from "react";
import { boardMaps, CHECKLIST_IN, checkRowsFrom, modelRules, type LitPart, type PartTone } from "@foundation/protocol";
import { workbook } from "../engine/workbook";
import { getState, sourceValueOf, subscribe } from "../state/store";
import { activeBoard, onBoardChange } from "../sync/board";
import type { Part } from "./assembly";

export interface CadRules {
  /** the checklists, by name */
  from: string[];
  lit: ReadonlyMap<string, LitPart>;
}

const held = new Map<string, CadRules>();
/** rules for a part that is on no board (#/design) */
export const holdCadRules = (card: string, r: CadRules) => void held.set(card, r);

interface Source {
  id: string;
  from: { panel: string; port: string } | null;
}
function sourcesOf(card: string): Source[] {
  const st = getState();
  const out: Source[] = [];
  for (const p of Object.values(st.panels)) {
    if (p.panel !== "checklist" || p.checks?.model?.card !== card) continue;
    const wire = Object.values(st.links).find((l) => l.to.panel === p.id && l.to.port === CHECKLIST_IN);
    out.push({ id: p.id, from: wire ? wire.from : null });
  }
  return out;
}

export function rulesOn(card: string): CadRules | null {
  const own = held.get(card);
  if (own) return own;
  const board = activeBoard();
  const list = sourcesOf(card);
  if (!board || !list.length) return null;
  const st = getState();
  const lists = boardMaps(board.doc).checklists;
  return {
    from: list.map((s) => st.panels[s.id].name),
    lit: modelRules(list.map((s) => ({ items: lists.get(s.id) ?? [], arrived: s.from ? checkRowsFrom(sourceValueOf(s.from)) : null, by: st.panels[s.id].checks!.model!.by }))),
  };
}

/** the same, kept up with the checklists, their wires and the tables behind them */
export function useCadRules(card: string): CadRules | null {
  const [tick, bump] = useState(0);
  useEffect(() => {
    const again = () => bump((n) => n + 1);
    // the store says something on every drag: only what these rules read counts
    const reads = () => {
      const st = getState();
      return sourcesOf(card).flatMap((s) => [s.id, st.panels[s.id].checks, st.panels[s.id].name, s.from?.panel, s.from?.port, s.from && st.panels[s.from.panel]?.outputs]);
    };
    let was = reads();
    const offStore = subscribe(() => {
      const now = reads();
      if (now.length === was.length && now.every((v, i) => v === was[i])) return;
      was = now;
      again();
    });
    const offCells = workbook.subscribeAll((t) => (!t || was.includes(t)) && again());
    let offItems = () => {};
    const watch = () => {
      offItems();
      const b = activeBoard();
      if (!b) return void (offItems = () => {});
      const m = boardMaps(b.doc).checklists;
      const on = (e: { keysChanged: Set<string> }) => [...e.keysChanged].some((k) => was.includes(k)) && again();
      m.observe(on);
      offItems = () => m.unobserve(on);
    };
    watch();
    const offBoard = onBoardChange(() => (watch(), again()));
    return () => {
      offStore();
      offCells();
      offItems();
      offBoard();
    };
  }, [card]);
  return useMemo(() => rulesOn(card), [card, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** what the rules say of a part, by its own name or its bodies' (a body sits in a group named by the part number) */
export function litOf(part: Pick<Part, "key" | "bodies">, lit: ReadonlyMap<string, LitPart>): LitPart | null {
  const own = lit.get(part.key);
  if (own) return own;
  for (const b of part.bodies) for (const k of b.keys) if (lit.has(k)) return lit.get(k)!;
  return null;
}

export const TONE_WORD: Record<PartTone, string> = { fail: "Fails", pass: "Passes", open: "Not read yet" };
export const TONE_ORDER: Record<PartTone, number> = { fail: 0, open: 1, pass: 2 };
