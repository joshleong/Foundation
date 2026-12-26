/**
 * The page's side of the vault: what it may ask of the shell, and what it is told. The shell's side is
 * crates/foundation-vault-tauri. A hidden line arrives as "there is one": showing or copying it is its
 * own ask, and a copy goes from the vault to the system's clipboard without passing through here.
 */
export type Kind = "key" | "computer" | "phone" | "service" | "secret";

export interface Line {
  label: string;
  secret: boolean;
  /** null when it is hidden */
  value: string | null;
  set: boolean;
}
export interface VaultCard {
  id: string;
  kind: Kind;
  title: string;
  /** whose card it is: a key of LOOKS */
  look: string;
  fields: Line[];
  /** when it last changed, ms */
  at: number;
  /** when each version before this one was made */
  earlier: number[];
}
export interface NewLine {
  label: string;
  secret: boolean;
  value: string | null;
  /** the line of the card as it was, kept as it is */
  keep: number | null;
}
export interface NewCard {
  id: string | null;
  /** the `at` of the card it was made from: one that changed meanwhile is refused */
  at: number | null;
  kind: Kind;
  title: string;
  look: string;
  fields: NewLine[];
}

export interface VaultState {
  is: "none" | "locked" | "open";
  /** there is a file, and why it can't be used */
  trouble: string | null;
  /** and a whole copy may take its place */
  damaged: boolean;
  /** a recovery key was written down for it */
  recovery: boolean;
  /** the app is running from a drive */
  carried: boolean;
  ways: { canHaveTune: boolean; tune: number | null; tuneShut: boolean; waitMs: number; mail: string | null; mailArrived: boolean; face: boolean };
  passkeys: { id: string; name: string; at: number }[];
  canPasskey: boolean;
  canFace: boolean;
  hasDrives: boolean;
  appGoesAlong: boolean;
  lockAfter: number;
}
export interface Drive {
  root: string;
  name: string;
  free: number;
  vault: "none" | "ours" | "other" | "damaged";
  app: boolean;
  level: { at: number; says: string | null } | null;
}
export interface Merged {
  taken: number;
  given: number;
}
/** a refusal: a code to act on, and the words for it */
export interface Said {
  code: "none" | "refused" | "slip" | "wait" | "shut" | "different" | "locked" | "closed" | "error";
  says: string;
}
export const saidOf = (e: unknown): Said => (e && typeof e === "object" && "says" in e ? (e as Said) : { code: "error", says: String((e as Error)?.message ?? e) });

export interface VaultDoor {
  state(): Promise<VaultState>;
  /** a new vault; answers with its recovery key, once, which `recoveryKeep` puts to use */
  create(tune: number[] | null): Promise<string>;
  tuneOpen(tune: number[]): Promise<void>;
  tuneSet(tune: number[]): Promise<void>;
  passkeyOpen(): Promise<void>;
  passkeyAdd(name: string): Promise<void>;
  passkeyRemove(id: string): Promise<void>;
  faceOpen(): Promise<void>;
  faceSet(on: boolean): Promise<void>;
  recoveryOpen(code: string): Promise<void>;
  /** a new one to write down; the one before it works until this one is kept */
  recoveryNew(): Promise<string>;
  recoveryKeep(): Promise<void>;
  /** opens the mail app on a ready draft; answers with its words */
  mailMake(to: string): Promise<string>;
  mailOpen(code: string): Promise<void>;
  mailForget(): Promise<void>;
  lock(): Promise<void>;
  touch(): Promise<void>;
  lockAfter(minutes: number): Promise<void>;
  cards(): Promise<VaultCard[]>;
  save(card: NewCard): Promise<string>;
  front(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  reveal(id: string, field: number, earlier?: number): Promise<string>;
  /** answers with how many seconds it stays on the clipboard */
  copy(id: string, field: number, earlier?: number): Promise<number>;
  drives(): Promise<Drive[]>;
  drivePut(root: string, withApp: boolean): Promise<void>;
  driveSync(root: string): Promise<Merged>;
  /** with no code: only in place of a damaged file here */
  driveJoin(root: string, code?: string): Promise<void>;
  /** the sealed file, as it is on disk */
  export(): Promise<Uint8Array>;
  take(file: Uint8Array, code?: string): Promise<Merged>;
  /** something changed that this page didn't do; the answer stops listening */
  on(fn: (what: "locked" | "cards" | "drives") => void): () => void;
}

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
type Listen = (event: string, fn: (payload: unknown) => void) => () => void;

/** the vault of the shell this page is in */
export function shellDoor(invoke: Invoke, listen: Listen): VaultDoor {
  const ask = <T>(cmd: string, args?: Record<string, unknown>) => invoke(`plugin:vault|${cmd}`, args) as Promise<T>;
  return {
    state: () => ask("state"),
    create: (tune) => ask("create", { tune }),
    tuneOpen: (tune) => ask("tune_open", { tune }),
    tuneSet: (tune) => ask("tune_set", { tune }),
    passkeyOpen: () => ask("passkey_open"),
    passkeyAdd: (name) => ask("passkey_add", { name }),
    passkeyRemove: (id) => ask("passkey_remove", { id, confirm: true }),
    faceOpen: () => ask("face_open"),
    faceSet: (on) => ask("face_set", { on }),
    recoveryOpen: (code) => ask("recovery_open", { code }),
    recoveryNew: () => ask("recovery_new"),
    recoveryKeep: () => ask("recovery_keep", { confirm: true }),
    mailMake: (to) => ask("mail_make", { to }),
    mailOpen: (code) => ask("mail_open", { code }),
    mailForget: () => ask("mail_forget"),
    lock: () => ask("lock"),
    touch: () => ask("touch"),
    lockAfter: (minutes) => ask("lock_after", { minutes }),
    cards: () => ask("cards"),
    save: (card) => ask("card_save", { card }),
    front: (id) => ask("card_front", { id }),
    remove: (id) => ask("card_remove", { id, confirm: true }),
    reveal: (id, field, earlier) => ask("reveal", { id, field, earlier: earlier ?? null }),
    copy: (id, field, earlier) => ask("copy", { id, field, earlier: earlier ?? null }),
    drives: () => ask("drives"),
    drivePut: (root, withApp) => ask("drive_put", { root, withApp }),
    driveSync: (root) => ask("drive_sync", { root }),
    driveJoin: (root, code) => ask("drive_join", { root, code: code ?? null }),
    export: async () => new Uint8Array(await ask<ArrayBuffer>("export")),
    take: (file, code) => ask("take", { bytes: [...file], code: code ?? null }),
    on: (fn) => listen("foundation-vault", (p) => fn(p as "locked" | "cards" | "drives")),
  };
}
