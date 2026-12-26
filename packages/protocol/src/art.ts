/**
 * The games' art books on a grid (2026-12-25, Josh: "pull in all the work that is being done in frontier and wild
 * child … approve, dissapprove and add notes … and that propogating back"). Each game keeps its own art book and
 * answers one small contract on this computer (docs/art-books.md); the server follows it and lays its items out as
 * cards (`panel: "artcard"`, `source`: "<book>/<item id>"). A card holds only which item it draws: its picture, its
 * words and what was said of it are read live, and every verdict and note goes back into the game's own book.
 */

export const ART_CONTRACT = 1;

export type ArtBookId = "frontier" | "wildchild";

/** the books there are: the grid each has, and where it usually answers on its own computer (a suggestion only).
 * `clay`: its 3D files carry the game's own marks where colours would be, so only their shape is shown */
export const ART_BOOKS: Record<ArtBookId, { id: ArtBookId; name: string; grid: string; usual: string; clay?: boolean }> = {
  frontier: { id: "frontier", name: "Frontier", grid: "art-frontier", usual: "http://127.0.0.1:4340", clay: true },
  wildchild: { id: "wildchild", name: "Wild Child", grid: "art-wildchild", usual: "http://127.0.0.1:4317" },
};
export const ART_BOOK_IDS = Object.keys(ART_BOOKS) as ArtBookId[];
export const isArtBook = (id: unknown): id is ArtBookId => typeof id === "string" && (ART_BOOK_IDS as string[]).includes(id);
export const artBookOfGrid = (grid: string | null | undefined): ArtBookId | null => ART_BOOK_IDS.find((b) => ART_BOOKS[b].grid === grid) ?? null;

export const ART_KINDS = ["picture", "film", "model"] as const;
export type ArtKind = (typeof ART_KINDS)[number];

export const ART_VERDICTS = ["approved", "disapproved", "redraw", ""] as const;
/** "" is no verdict: what one is taken back to */
export type ArtVerdict = (typeof ART_VERDICTS)[number];

/** one picture, film or 3D object of a book, in its newest version */
export interface ArtItem {
  id: string;
  kind: ArtKind;
  title: string;
  say: string;
  group: string;
  /** when it was made (ISO) */
  made: string;
  /** which version: an answer counts for this one only */
  v: string;
  /** its number in the book, when it has one */
  no: string;
  type: string;
  size: number;
  /** whether there is a smaller still of it (`size=small | large`) */
  small: boolean;
  verdict: ArtVerdict;
  note: string;
  /** who gave the verdict: a name the book keeps. Empty: it was given in the book itself */
  by: string;
  at: string;
}

/** how a book stands on this server */
export interface ArtBookState {
  id: ArtBookId;
  name: string;
  grid: string;
  /** off: nobody has connected it; live: followed; lost: connected, and not answering now */
  state: "off" | "connecting" | "live" | "lost";
  /** when it last answered (ms) */
  seen: number | null;
  counts: Record<ArtKind, number>;
  /** how many of each kind are not on the grid yet */
  waiting: Record<ArtKind, number>;
  /** what asking for a redraw does there, in the book's own words */
  redraw: string;
  /** why it isn't answering */
  error?: string;
  /** its address and who may open its grid: an admin's to see */
  address?: string;
  everyone?: boolean;
}

/** what came of an answer to several items: each has it, or says why not */
export interface ArtAnswered {
  items: ArtItem[];
  failed: Array<{ id: string; error: string }>;
}

/** an artcard's `source`: "<book>/<item id>"; ART_ABOUT in place of the id draws the book itself */
export const ART_ABOUT = "@book";
export const artSource = (book: ArtBookId, item: string) => `${book}/${item}`;
export function artSourceOf(source: string | null | undefined): { book: ArtBookId; item: string } | null {
  const cut = source?.indexOf("/") ?? -1;
  if (!source || cut < 1) return null;
  const book = source.slice(0, cut);
  const item = source.slice(cut + 1);
  return isArtBook(book) && item ? { book, item } : null;
}
export const artSectionId = (kind: ArtKind | "about") => `art-${kind}`;

/** a note, and how many cards one press may answer */
export const ART_NOTE_MAX = 1200;
export const ART_ANSWER_MAX = 100;
