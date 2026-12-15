/**
 * Notes drawn on a CAD card's model (2026-12-11, Josh: "implement slicing, and drawing notes from vision"): a pen
 * stroke, or words at a point. Each note is one entry of the board's `cadNotes` map under `<card id>/<note id>`, apart
 * from the card: two people drawing on one part at once both keep their strokes, an undo takes back only your own
 * note, and moving or resizing the card never sends its strokes again.
 *
 * Points are in the file's own coordinates, so a note stays where it was put however the part is turned, stood up or
 * cut on anyone's screen. A note starts on the part ("surface") or beside it ("view": it lies on the plane through the
 * part's middle that faced the person, and shows from about that side).
 *
 * A note can say something too (2026-12-13, Josh: "the ability to add a text/audio note to it as well"): words (a
 * "text" note is its words; a stroke may carry some), and a voice clip recorded on a person's press of Record and
 * archived as an upload, as a voice note on the grid is (docs/timeline.md §4). The note names the clip by its file id.
 *
 * The board document is written by every editor's device, so an entry is read as untrusted: `cadNoteFrom` rebuilds it
 * from the fields named here, and a malformed one is not there. `by` is the name the writer gave, a label: it is never
 * who the server says did a thing.
 */
import type * as Y from "yjs";

export const CAD_NOTE_INKS = ["rose", "amber", "green", "blue"] as const;
export type CadNoteInk = (typeof CAD_NOTE_INKS)[number];
export type CadVec = [number, number, number];

export interface CadNote {
  id: string;
  kind: "ink" | "text";
  on: "surface" | "view";
  ink: CadNoteInk;
  /** x, y, z, x, y, z … in the file's coordinates: a stroke's line, or the one point the words are at */
  points: number[];
  /** the way from the part to the person's eye when it was made, in the file's coordinates (length 1) */
  from: CadVec;
  /** a "text" note's words, or what a stroke says */
  text?: string;
  /** a voice clip it carries: an archived upload, by its file id */
  voice?: CadVoice;
  /** the writer's name, as their device gave it (a label) */
  by: string;
  /** when (ms since the epoch) */
  at: number;
}

export interface CadVoice {
  fileId: string;
  /** how long it runs (ms), and its type as recorded */
  ms: number;
  mime: string;
  /** its loudness, about 48 steps of 0..1, for its drawn wave */
  peaks?: number[];
}

/** the longest voice clip a note carries (as a voice note on the grid) */
export const CAD_VOICE_MS = 5 * 60_000;

/** the most points a stroke keeps, the most words say, and the most notes one card shows */
export const CAD_NOTE_POINTS = 400;
export const CAD_NOTE_CHARS = 280;
export const CAD_NOTES_SHOWN = 300;

const MAP = "cadNotes";
const ID = /^[\w:.-]{1,80}$/;
const LIMIT = 1e9;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < LIMIT;

export const cadNoteMap = (doc: Y.Doc) => doc.getMap<CadNote>(MAP);
const keyOf = (card: string, id: string) => `${card}/${id}`;

/** one note from untrusted data, or null */
export function cadNoteFrom(v: unknown): CadNote | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== "string" || !ID.test(r.id)) return null;
  if (r.kind !== "ink" && r.kind !== "text") return null;
  if (r.on !== "surface" && r.on !== "view") return null;
  const ink = (CAD_NOTE_INKS as readonly unknown[]).includes(r.ink) ? (r.ink as CadNoteInk) : CAD_NOTE_INKS[0];
  const pts = r.points;
  if (!Array.isArray(pts) || pts.length % 3 || !pts.every(num)) return null;
  if (r.kind === "ink" ? pts.length < 6 || pts.length > CAD_NOTE_POINTS * 3 : pts.length !== 3) return null;
  const f = r.from;
  if (!Array.isArray(f) || f.length !== 3 || !f.every(num)) return null;
  const len = Math.hypot(f[0], f[1], f[2]);
  if (len < 1e-6) return null;
  const text = typeof r.text === "string" ? r.text.trim().slice(0, CAD_NOTE_CHARS) : "";
  if (r.kind === "text" && !text) return null;
  return {
    id: r.id,
    kind: r.kind,
    on: r.on,
    ink,
    points: pts as number[],
    from: [f[0] / len, f[1] / len, f[2] / len],
    ...(text ? { text } : {}),
    ...(voiceFrom(r.voice) ? { voice: voiceFrom(r.voice)! } : {}),
    by: typeof r.by === "string" ? r.by.slice(0, 80) : "",
    at: num(r.at) ? r.at : 0,
  };
}

/** a voice clip from untrusted data: an archived file's id, a sound type, a length; else none */
function voiceFrom(v: unknown): CadVoice | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.fileId !== "string" || !/^[\w.-]{1,120}$/.test(r.fileId)) return null;
  if (typeof r.mime !== "string" || !/^audio\/[\w.+-]{1,40}(;[\w=.,\s-]{0,60})?$/.test(r.mime)) return null;
  if (!num(r.ms) || r.ms <= 0 || r.ms > CAD_VOICE_MS + 5000) return null;
  const peaks = Array.isArray(r.peaks) && r.peaks.length <= 96 && r.peaks.every((p) => num(p) && p >= 0 && p <= 1) ? (r.peaks as number[]) : undefined;
  return { fileId: r.fileId, ms: Math.round(r.ms), mime: r.mime, ...(peaks ? { peaks } : {}) };
}

/** the archived files a card's notes name (their voice clips): they go where the card goes */
export const cadNoteFiles = (notes: readonly CadNote[]) => notes.flatMap((n) => (n.voice ? [n.voice.fileId] : []));

/** every note by the card it is on, each card's oldest first (a malformed one left out) */
export function cadNotesByCard(doc: Y.Doc): Map<string, CadNote[]> {
  const out = new Map<string, CadNote[]>();
  for (const [key, v] of cadNoteMap(doc).entries()) {
    const n = cadNoteFrom(v);
    const card = n && key.endsWith(`/${n.id}`) ? key.slice(0, -n.id.length - 1) : "";
    if (!n || !card) continue;
    const list = out.get(card);
    if (list) list.push(n);
    else out.set(card, [n]);
  }
  for (const [card, list] of out) out.set(card, list.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(-CAD_NOTES_SHOWN));
  return out;
}

export const cadNotesOf = (doc: Y.Doc, card: string): CadNote[] => cadNotesByCard(doc).get(card) ?? [];

/** put a note on a card (or write it again). Call inside a transaction */
export function setCadNote(doc: Y.Doc, card: string, note: CadNote) {
  cadNoteMap(doc).set(keyOf(card, note.id), note);
}

export function dropCadNote(doc: Y.Doc, card: string, id: string) {
  cadNoteMap(doc).delete(keyOf(card, id));
}

/** a card that goes takes its notes with it. Call inside the transaction that removes the card */
export function dropCadNotes(doc: Y.Doc, card: string) {
  const m = cadNoteMap(doc);
  for (const key of [...m.keys()]) if (key.startsWith(`${card}/`)) m.delete(key);
}
