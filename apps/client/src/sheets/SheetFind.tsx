/** Find and replace in the full-size sheet (⌘F): what cells show or hold, in the rows that show, one after the other. */
import { useMemo, useState } from "react";
import { FindBox } from "../components/FindBox";
import type { TableMeta } from "../state/store";
import type { Pos } from "./sheetOps";

export function SheetFind({ table, version, canWrite, at, wordsAt, rawAt, hiddenRow, onGo, onWrite, onClose }: {
  table: TableMeta;
  version: number;
  canWrite: boolean;
  at: Pos;
  wordsAt(c: number, r: number): string;
  rawAt(c: number, r: number): string;
  hiddenRow(r: number): boolean;
  onGo(p: Pos): void;
  onWrite(cells: Array<{ c: number; r: number; raw: string }>): boolean;
  onClose(): void;
}) {
  const [want, setWant] = useState("");
  const [to, setTo] = useState("");
  const key = want.toLowerCase();
  const hits = useMemo(() => {
    const out: Pos[] = [];
    if (!key) return out;
    for (let r = 0; r < table.rows; r++) {
      if (hiddenRow(r)) continue;
      for (let c = 0; c < table.cols; c++) {
        const raw = rawAt(c, r);
        if (raw && !raw.includes("::") && (raw.toLowerCase().includes(key) || wordsAt(c, r).toLowerCase().includes(key))) out.push({ c, r });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, table, version, hiddenRow]);
  const now = hits.findIndex((h) => h.c === at.c && h.r === at.r);
  const go = (by: 1 | -1) => {
    if (!hits.length) return;
    if (now >= 0) return onGo(hits[(now + by + hits.length) % hits.length]);
    const after = hits.findIndex((h) => h.r > at.r || (h.r === at.r && h.c > at.c));
    onGo(by > 0 ? hits[after < 0 ? 0 : after] : hits[(after < 0 ? hits.length : after) - 1] ?? hits[hits.length - 1]);
  };
  const swap = (p: Pos) => {
    const raw = rawAt(p.c, p.r);
    const low = raw.toLowerCase();
    let out = "";
    let i = 0;
    for (let j = low.indexOf(key); j >= 0; j = low.indexOf(key, i)) {
      out += raw.slice(i, j) + to;
      i = j + key.length;
    }
    return { ...p, raw: out + raw.slice(i) };
  };
  const inRaw = hits.filter((p) => rawAt(p.c, p.r).toLowerCase().includes(key));
  const one = () => {
    if (now >= 0 && inRaw.includes(hits[now])) onWrite([swap(hits[now])]);
    go(1);
  };
  return (
    <FindBox
      hook="sheet"
      label="Find in this table"
      want={want}
      setWant={setWant}
      to={to}
      setTo={setTo}
      count={hits.length}
      now={now}
      canWrite={canWrite}
      can={{ all: inRaw.length, now: now >= 0 && inRaw.includes(hits[now]) }}
      onGo={go}
      onOne={one}
      onAll={() => onWrite(inRaw.map(swap))}
      onClose={onClose}
    />
  );
}
