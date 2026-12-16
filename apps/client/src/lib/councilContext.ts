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
type Cells = ReturnType<typeof boardMaps>["cells"];
const unsafeText = /<\||https?:\/\/|(?:img|file|place)::|\bdata:|[\p{Cc}\u202a-\u202e\u2066-\u2069]/iu;

function readableSheet(table: TableDoc, cells: Cells) {
  const map = cells.get(table.id);
  if (!map || table.feed || table.merges?.length) return;
  if (!Number.isSafeInteger(table.rows) || !Number.isSafeInteger(table.cols) || table.rows < 1 || table.cols < 1) return;
  if (table.filters && (!Array.isArray(table.filters) || table.filters.some(Boolean))) return;
  const row = (r: number) => {
    const values: (string | undefined)[] = [];
    for (let c = 0; c < Math.min(table.cols, 8); c++) {
      const key = c + "," + r;
      const raw = map instanceof Y.Map ? map.get(key) : map[key];
      const kind = columnTypeOf(table.colTypes, c);
      const omit = ["image", "link", "place"].includes(kind) || (raw != null &&
        (typeof raw !== "string" || raw.length > 280 || /^\s*'?=/.test(raw) || unsafeText.test(raw)));
      // Undefined is withheld. A genuinely blank checkbox is unchecked.
      values.push(omit ? undefined : plain(raw, 280));
    }
    return values;
  };
  const first = row(0);
  const headers = table.rows > 1 && (table.headerRow ?? looksLikeHeader(first)) ? first : [];
  return { headers, row: (r: number) => r === 0 ? first : row(r) };
}

function tableRows(table: TableDoc, cells: Cells, question: string) {
  const sheet = readableSheet(table, cells);
  if (!sheet) return [];
  const rows: string[] = [];
  const wanted = rowRequest(question);
  const { headers } = sheet;
  for (let r = headers.length ? 1 : 0; r < Math.min(table.rows, 40); r++) {
    if (wanted && r + 1 !== wanted.number + (wanted.unit !== "row" && headers.length ? 1 : 0)) continue;
    const values = sheet.row(r);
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
  const match = /\b(?:(first|second|third|fourth|fifth)\s+(row|item|task)|(row|item|task)\s*#?\s*(\d+|one|two|three|four|five))\b/.exec(question);
  if (!match) return;
  const number = match[1] ? ["first", "second", "third", "fourth", "fifth"].indexOf(match[1]) + 1 :
    /^\d+$/.test(match[4]) ? Number(match[4]) : ["one", "two", "three", "four", "five"].indexOf(match[4]) + 1;
  return { number, unit: match[2] ?? match[3], before: question.slice(0, match.index), after: question.slice(match.index + match[0].length) };
}

const unavailable = "I can’t read that entry in full. Please check the table on the Grid.";
const spokenName = (s: string) => s.toLowerCase().replace(/\s+·\s+/g, " ");

// Only literal, single-position requests bypass the model. Keep commentary,
// creative work and comparisons on the usual turn. Never guess from history.
export function councilReadback(doc: Y.Doc, section: string, task: string): string | undefined {
  const question = task.trim().toLowerCase().replace(/\s+/g, " ").replace(/[?.!]+$/, "");
  const wanted = rowRequest(question);
  if (!wanted || !/^(?:(?:can|could|would|will) you )?(?:please )?(?:read(?: me| out)?|quote|what(?: is|['’]s)(?: in| on)?) (?:the )?$/.test(wanted.before)) return;
  const suffix = /^(?: (?:on|in|of|from) (?:the )?(.+))?$/.exec(wanted.after);
  if (!suffix || /\b(previous|earlier|original|discussed|about|then)\b|[,?]/.test(wanted.after)) return;
  const { unit, number } = wanted;
  const target = suffix[1] ?? (unit === "task" ? "checklist" : "table");
  const list = /^(?:current )?checklist$/.test(target);
  const anyTable = /^(?:current )?(?:table|sheet|spreadsheet)$/.test(target);
  const maps = boardMaps(doc);
  let table: TableDoc | undefined;
  for (const [id, obj] of maps.objects) {
    if (obj?.kind !== "table" || obj.sectionId !== section || id !== obj.id) continue;
    if (list ? columnTypeOf(obj.colTypes, 0) !== "checkbox" :
      !anyTable && spokenName(plain(obj.name, 80)) !== spokenName(target)) continue;
    if (table) return "I found more than one match. Can you give me a unique table name?";
    table = obj;
  }
  // “What’s the first item on our agenda?” can be a discussion question.
  if (!table && wanted.before.startsWith("what") && unit !== "row" && !list && !anyTable) return;
  if (!table) return "I can’t find that table in this section. What’s its name?";
  if (typeof table.name !== "string" || !table.name.trim() || table.name.length > 80 || unsafeText.test(table.name) || table.cols > 8) return unavailable;
  for (const edge of maps.links.values()) if (edge?.to?.panel === table.id) return unavailable;
  const sheet = readableSheet(table, maps.cells);
  if (!sheet) return unavailable;
  if (unit !== "row" && table.headerRow == null && sheet.row(0).includes(undefined)) return unavailable;
  const r = number - 1 + (unit !== "row" && sheet.headers.length ? 1 : 0);
  if (number < 1 || r >= Math.min(table.rows, 40)) return unavailable;
  const values = sheet.row(r);
  const header = r === 0 && sheet.headers.length > 0;
  const labels = header ? [] : sheet.headers;
  if (values.includes(undefined) || labels.includes(undefined)) return unavailable;
  const checkbox = (c: number) => !header && columnTypeOf(table.colTypes, c) === "checkbox";
  if (!values.some((v, c) => v && !checkbox(c))) return unavailable;
  const position = unit[0].toUpperCase() + unit.slice(1) + " " + number;
  const name = plain(table.name, 80);
  const tick = (c: number) => isTicked(values[c]) ? "checked" : "unchecked";
  const lead = checkbox(0) && !labels[0] ? position + " on " + name + " is " + tick(0) + ". It" : position + " in " + name;
  const fields = values.map((v, c) => {
    if (checkbox(c)) v = c === 0 && !labels[0] ? "" : tick(c);
    return v && labels[c] ? labels[c] + ", " + v : v;
  }).filter(Boolean);
  const answer = lead + " reads “" + fields.join(". ") + "”";
  // The server speaks the first 500 characters. Never cut off a unit or qualification.
  return answer.length <= 500 ? answer : unavailable;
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
