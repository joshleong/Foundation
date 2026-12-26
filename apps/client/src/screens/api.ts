/**
 * Screens (docs/screens.md): the shapes the server answers with (apps/server/src/screens.ts) and the
 * calls a person's Foundation and a display make. The server is the one source of a screen's state;
 * the page only asks.
 */
import { api } from "../lib/api";

export type ScreenKind = "vibe_board" | "tv" | "projector" | "browser";
export const SCREEN_KINDS: Array<{ value: ScreenKind; label: string }> = [
  { value: "vibe_board", label: "Vibe Board" },
  { value: "tv", label: "TV" },
  { value: "projector", label: "Projector" },
  { value: "browser", label: "Computer" },
];

export interface Showing {
  board: string;
  boardName: string;
  section: string | null;
  /** the presence whose view the screen follows (lead.ts), while that window has the grid open */
  follow: number | null;
  by: string;
  at: number;
}

export interface Screen {
  id: string;
  name: string;
  kind: ScreenKind;
  pairedBy: string;
  pairedAt: number;
  online: boolean;
  lastSeen: number | null;
  showing: Showing | null;
}

export interface Me {
  /** the server's build: a new one means this page is an old one */
  build?: string;
  state: "pending" | "paired";
  code?: string;
  codeExpires?: number;
  screen?: Screen;
}

// a person's Foundation
export const listScreens = () => api<{ screens: Screen[] }>("/api/screens").then((r) => r.screens);
export const pairScreen = (code: string, name: string, kind: ScreenKind) => api<{ screen: Screen }>("/api/screens/pair", { method: "POST", json: { code, name, kind } }).then((r) => r.screen);
export const showOnScreen = (id: string, board: string, how: { section?: string; follow?: number } = {}) => api<{ screen: Screen }>(`/api/screens/${encodeURIComponent(id)}/show`, { method: "POST", json: { board, ...how } }).then((r) => r.screen);
/** a grid's sections, to put one of them up alone; a grid that can't be read has none to offer */
export const gridSections = (board: string) =>
  api<{ sections: Array<{ id: string; name: string }> }>(`/api/boards/${encodeURIComponent(board)}/outline`).then(
    (r) => r.sections.map((s) => ({ id: s.id, name: s.name })),
    () => [],
  );
export const stopScreen = (id: string) => api<{ screen: Screen }>(`/api/screens/${encodeURIComponent(id)}/stop`, { method: "POST" }).then((r) => r.screen);
export const renameScreen = (id: string, name: string) => api<{ screen: Screen }>(`/api/screens/${encodeURIComponent(id)}/rename`, { method: "POST", json: { name } }).then((r) => r.screen);
export const forgetScreen = (id: string) => api(`/api/screens/${encodeURIComponent(id)}`, { method: "DELETE", json: { confirm: true } });

// the display itself
export const screenHello = () => api<Me>("/api/screens/hello", { method: "POST" });
export const screenMe = () => api<Me>("/api/screens/me");

/** "K7P3QX" read across a room: two groups of three */
export const spacedCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;

/** what a screen's row says about it (the picker beside it names the grid) */
export function screenState(s: Screen): string {
  if (!s.online) return s.lastSeen ? "Offline" : "Not seen yet";
  if (!s.showing) return "Ready";
  return s.showing.follow === null ? `Showing ${s.showing.boardName} · by ${s.showing.by}` : `Following ${s.showing.by}`;
}
