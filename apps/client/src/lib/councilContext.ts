import * as Y from "yjs";
import {
  boardMaps, columnTypeOf, GRID_PLACE, isTicked, looksLikeHeader, noteTextOf, postedAgentsOf,
  type HuddleLine, type MeetingSeat, type ObjectDoc, type TableDoc,
} from "@foundation/protocol";
import { workSection } from "../panels/meetingCouncil";

type Board = { boardId: string; isReadOnly: boolean; status: string; fromDevice: boolean; doc: Y.Doc };

/** The call can stay open when its host changes Grids. Check again after inference. */
export function liveCouncilSection(board: Board, boardId: string, portal: string, member: MeetingSeat) {
  if (board.status !== "live" || board.fromDevice) return;
  const { objects, sections } = boardMaps(board.doc);
  const call = objects.get(portal);
  if (call?.kind !== "panel" || call.id !== portal) return;
  const id = workSection(boardId, board, call);
  const seat = member.council;
  if (!id || !seat || (seat.place !== GRID_PLACE && seat.place !== id)) return;
  const section = sections.get(id);
  if (!section || section.id !== id || section.archived || section.archivedAt != null) return;
  const current = postedAgentsOf(board.doc, seat.place).find(a => a.id === seat.seatId);
  if (current && (current.alias?.trim() || current.name) === member.name && current.role === member.role) return id;
}

const plain = (value: unknown, limit: number) => {
  if (typeof value !== "string") return "";
  const text = value.slice(0, limit + 1).replace(/<\|.*?\|>/g, "").replace(/\s+/g, " ").trim();
  return value.length > limit ? text.replace(/\S+$/, "").trimEnd() + "…" : text;
};

// Read individual raw cells. Never resolve formulas, expand references, upgrade
// an old sheet or copy a large workbook just to answer a question.
function tableRows(table: TableDoc, cells: ReturnType<typeof boardMaps>["cells"], question: string) {
  const map = cells.get(table.id);
  if (!map || table.feed || table.merges?.length) return [];
  if (table.filters && (!Array.isArray(table.filters) || table.filters.some(Boolean))) return [];
  const rows: string[] = [];
  const wanted = rowRequest(question);
  let headers: (string | undefined)[] = [];
  for (let r = 0; r < Math.min(table.rows, 40); r++) {
    // Always inspect row 1 for the labels. Task numbering skips a header.
    if (r > 0 && wanted && r + 1 !== wanted.number + (wanted.item && headers.length ? 1 : 0)) continue;
    const values: (string | undefined)[] = [];
    for (let c = 0; c < Math.min(table.cols, 8); c++) {
      const key = c + "," + r;
      const raw = map instanceof Y.Map ? map.get(key) : map[key];
      const kind = columnTypeOf(table.colTypes, c);
      const omit = ["image", "link", "place"].includes(kind) || (raw != null &&
        (typeof raw !== "string" || raw.length > 280 || /^\s*'?(?:=|img::|file::|place::|https?:\/\/|data:)/i.test(raw)));
      // Undefined is withheld. A genuinely blank checkbox is unchecked.
      values.push(omit ? undefined : plain(raw, 280));
    }
    if (!r && table.rows > 1 && (table.headerRow ?? looksLikeHeader(values))) {
      headers = values;
      continue;
    }
    if (wanted && !r && wanted.number !== 1) continue;
    if (!values.some(Boolean)) continue;
    const parts = values.map((value, c) => {
      if (value == null) return "";
      if (columnTypeOf(table.colTypes, c) === "checkbox") value = isTicked(value) ? "checked" : "unchecked";
      if (!value) return "";
      return headers[c] ? headers[c] + ": " + value : value;
    }).filter(Boolean);
    rows.push("Row " + (r + 1) + " · " + parts.join(" | "));
  }
  if (wanted && !rows.length) return ["No readable entry at that position in the available excerpt."];
  return rows;
}

// A small model can mistake a longer second task for the first. Resolve a
// single explicit position in the sheet before ranking free-form questions.
function rowRequest(question: string) {
  if (/\b(and|or|compare|through|versus)\b|\d\s*(?:to|[-–,])\s*\d/.test(question)) return;
  const match = /\b(?:(first|second|third|fourth|fifth)\s+(row|item|task)|(row|item|task)\s*#?\s*(\d+))\b/.exec(question);
  if (!match) return;
  const number = match[4] ? Number(match[4]) : ["first", "second", "third", "fourth", "fifth"].indexOf(match[1]) + 1;
  return { number, item: (match[2] ?? match[3]) !== "row" };
}

const tokens = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Choose complete rows within the available space, then restore their sheet order.
function bestRows(rows: string[], score: (s: string) => number, budget: number) {
  const ranked = rows.map((text, i) => ({ text, i, rank: score(text) })).sort((a, b) => b.rank - a.rank);
  const kept = [];
  for (const row of ranked) {
    if (row.text && row.text.length + 1 <= budget) {
      kept.push(row);
      budget -= row.text.length + 1;
      if (kept.length === 6) break;
    }
  }
  return kept.sort((a, b) => a.i - b.i).map(r => r.text);
}

/** One bounded excerpt of the live section per addressed turn, with no document cache. */
export function councilContext(doc: Y.Doc, section: string, line: HuddleLine, lines: HuddleLine[]) {
  const maps = boardMaps(doc);
  const question = line.text.slice(0, 1000).toLowerCase();
  const words = new Set(tokens(question));
  const score = (text: string) => [...new Set(tokens(text))].filter(w => words.has(w)).length;
  const prior = lines.filter(l => l.id !== line.id && (l.source !== "agent" || l.replyTo));
  const recent = prior.filter(l => l.source === "agent" && l.cardId).slice(-4).map(l => l.cardId);
  const historical = /\b(said|original|originally|earlier|previous|discussed|used to)\b/.test(question);
  const lookup = !historical && /\b(what|which|who|quote|read|find)\b/.test(question);
  const cards: { obj: ObjectDoc; name: string; rank: number; direct: boolean }[] = [];
  for (const [id, obj] of maps.objects) {
    if (obj?.sectionId !== section || id !== obj.id || (obj.kind === "note" && obj.ref)) continue;
    if (obj.kind === "panel" && obj.panel !== "file" && obj.panel !== "checklist") continue;
    const name = plain(obj.name, 80);
    if (!name) continue;
    const kind = obj.kind === "panel" ? obj.panel : obj.kind;
    const named = name.length > 2 && question.includes(name.toLowerCase());
    const list = kind === "checklist" || obj.kind === "table" && columnTypeOf(obj.colTypes, 0) === "checkbox";
    const focus = lookup && (named || words.has(kind) || list && words.has("checklist"));
    const rank = (named ? 20 : 0) + (focus ? 10 : 0) + score(name) + recent.lastIndexOf(id) + 1;
    cards.push({ obj, name, rank, direct: focus && (named || recent.includes(id)) });
  }
  const wired = new Set<string>();
  for (const edge of maps.links.values()) if (edge?.to?.panel) wired.add(edge.to.panel);
  const excerpts: string[] = [];
  const included = new Set<string>();
  let left = 1100;
  for (const { obj, name, direct } of cards.sort((a, b) => b.rank - a.rank || b.obj.bornAt - a.obj.bornAt).slice(0, 12)) {
    if (left < 20) break;
    if (name.length > left) continue;
    let parts: string[] = [];
    if (obj.kind === "note" && !wired.has(obj.id)) parts = [plain(noteTextOf(doc, obj), 360)];
    if (obj.kind === "table" && !wired.has(obj.id)) parts = tableRows(obj, maps.cells, direct ? question : "");
    if (obj.kind === "panel" && obj.panel === "checklist") {
      // Wired rule status depends on live inputs. Supply the rule, not a stale verdict.
      parts = (maps.checklists.get(obj.id) ?? []).slice(0, 40).map(item =>
        [plain(item.clause, 48), plain(item.title, 140)].filter(Boolean).join(" · "));
    }
    const rows = bestRows(parts, score, Math.min(680, left) - name.length);
    const excerpt = [name, ...rows].join("\n");
    // A direct lookup of the last linked card needs its live text on its own.
    // Earlier instructions to draft that card can otherwise override the edit.
    if (direct && rows.length) return { section: excerpt, history: "" };
    excerpts.push(excerpt);
    left -= excerpt.length + 1;
    if (rows.length) included.add(obj.id);
  }
  const history = prior.filter(l => historical || !l.cardId || !included.has(l.cardId)).slice(-6)
    .map(l => plain(l.speaker, 80) + ": " + plain(l.text, 260)).join("\n");
  return { section: excerpts.join("\n"), history };
}
