/**
 * Foundation's avatars (2026-11-17, Josh: "visualize that the Characters are being exported to the Section on
 * the left through the pipes … a Node that can accept Character Input Cards through the flow interface, that
 * shows that they have been set as avatars for Foundation to use anywhere. Breaking a connection will remove
 * that … the uploader can force a manual upload, but also can set a timer").
 *
 * 2026-12-05, Josh: "I want the Avatars that we make to be part of the server … be clear that we are exporting
 * it to a server database that is updating them for foundation." Three facts about a character, each with one
 * owner, said apart on the card:
 *
 *  - **Approved**: its card's own word (`CharacterState.approval`): a person's press, or the server's when a
 *    wire into the uploader is taken off (archived) or put back (approved again).
 *  - **On this server**: finished, approved and its card standing. That is what `GET /api/characters` offers
 *    (`characterChoosable`, server `roster()`), kept in this server's database, so every Foundation connected
 *    to this server wears it the moment it is so, with no upload.
 *  - **Shipped with the app**: in main's starter set, as last read or shipped. A ship copies this server's
 *    avatars into `apps/server/starter/characters` on main and pushes it (a release); a new install starts
 *    with them, and an install withdraws one main no longer lists when its server next starts. A ship is a
 *    person's press or a person's timer.
 *
 * The uploader is a card (`panel: "uploader"`) with one input. What is wired into it shows as tiles: a
 * character card's own output, a section (every character card in it), a collection (the characters it
 * holds) or a studio flow's Output node (its set's finished characters). Taking a wire off archives the
 * characters only it brought (when no other uploader on this server brings them either); wiring them back
 * brings them back.
 *
 * The server alone writes this, in the board's `uploaders` map. Its history is the server's (SQLite
 * `avatar_changes`): no route or tool writes it.
 */

/** the uploader's input, by name, and the type every character wire carries */
export const UPLOADER_IN = "avatars";
export const CHARACTER_TYPE = "character";
/** a character card's output, by name */
export const CHARACTER_OUT = "character";
/** a wire whose source is a section, not a card, leaves by this port */
export const SECTION_PORT = "characters";

/** how often a timer uploads; 0 is off */
export const UPLOAD_EVERY: ReadonlyArray<{ ms: number; label: string }> = [
  { ms: 0, label: "Off" },
  { ms: 60 * 60 * 1000, label: "Every hour" },
  { ms: 6 * 60 * 60 * 1000, label: "Every 6 hours" },
  { ms: 24 * 60 * 60 * 1000, label: "Every day" },
  { ms: 7 * 24 * 60 * 60 * 1000, label: "Every week" },
];

/** one character on an uploader */
export interface UploaderEntry {
  /** the character (an original's id: a copy's card counts as its original) */
  id: string;
  name: string;
  set: string;
  form: "model" | "mesh";
  /** its card on this board */
  panel?: string;
  /** form:set:name, how every install knows it */
  key: string;
  /** brought by one of this uploader's wires (false: only main has it, so it leaves the app at the next ship) */
  wired: boolean;
  /** Approved: its card's own word; absent when this server has no such character (only main has it) */
  approval?: "approved" | "pending" | "archived";
  /** its last stage is done */
  ready: boolean;
  /** On this server: finished, approved, its card standing; every Foundation connected to this server wears it now */
  onServer: boolean;
  /** Shipped with the app: in main's starter set, as last read or shipped */
  shipped: boolean;
  /** what it waits for, or why it leaves, in a few words */
  why?: string;
  /** what brought it: "Characters · Anime", "its card" */
  via?: string;
}

/** where a tile stands, from its facts: on this server, wired but waiting, or leaving the app at the next ship */
export const entryStanding = (e: Pick<UploaderEntry, "wired" | "onServer">): "avatar" | "waiting" | "removed" => (!e.wired ? "removed" : e.onServer ? "avatar" : "waiting");

/** one change to this server's avatars, as the server recorded it (SQLite `avatar_changes`; no route or tool writes it) */
export interface AvatarChange {
  at: number;
  /** added: on this server for the first time · archived: taken off it (kept) · back: on it again · removed: its card was taken off the grid · shipped: copied into the app's starter set */
  what: "added" | "archived" | "back" | "removed" | "shipped";
  /** the character's name; for a ship, what changed ("+Aoi, −Old") */
  name: string;
  character?: string;
  /** who did it: the session's person or agent, or "the system" (a timer, the starter set, a stage landing) */
  by: string;
  byKind: "person" | "agent" | "system";
  /** why, in a few words */
  detail?: string;
}

/** how many changes the card shows */
export const AVATAR_HISTORY = 20;

/** a ship: this server's avatars copied into main's starter set */
export interface UploadResult {
  at: number;
  /** "pushed": a commit went to main; "same": main already had this set; "failed" */
  outcome: "pushed" | "same" | "failed";
  /** what happened, in a line */
  text: string;
  commit?: string;
  /** "manual" or "timer", and the person whose press or timer it was */
  by: string;
  how: "manual" | "timer";
  added?: string[];
  removed?: string[];
}

export interface UploaderState {
  /** what this uploader's wires bring, and what main has that this server doesn't (leaving at the next ship) */
  entries: UploaderEntry[];
  /** this server's avatars: how many, and the ones no wire into this card brings (another grid, a section not wired) */
  server: { count: number; unwired: Array<{ id: string; name: string; form: "model" | "mesh"; shipped: boolean }> };
  /** the newest changes to this server's avatars, newest first (at most AVATAR_HISTORY) */
  history: AvatarChange[];
  /** the keys main's starter set has, as last read or uploaded */
  inMain: string[];
  /** a timer: how often (ms; 0 or absent: off), who set it, and when it next runs */
  every?: number;
  everyBy?: string;
  nextAt?: number;
  /** an upload under way */
  running?: boolean;
  last?: UploadResult;
  /** why this server can't upload (not a checkout of the repo, no git): shown on the card */
  cannot?: string;
  /** where an upload goes, for the card: "joshleong/Foundation · main" */
  target?: string;
}

/** how every install names a character of the starter set */
export const avatarKey = (c: { form: string; set: string; name: string }) => `${c.form}:${c.set.trim().toLowerCase()}:${c.name.trim().toLowerCase()}`;
