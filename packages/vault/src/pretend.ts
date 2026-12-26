/**
 * A vault that is only pretend: for the design page, the simulator and the browser checks. It keeps
 * made-up cards in memory, encrypts nothing and copies nothing. No shell uses it.
 */
import type { Drive, VaultCard, VaultDoor, VaultState } from "./door.ts";

const line = (label: string, value: string, secret = false) => ({ label, value, secret });
type Kept = { id: string; kind: VaultCard["kind"]; title: string; look: string; fields: { label: string; value: string; secret: boolean }[]; at: number; earlier: { at: number; fields: Kept["fields"] }[] };
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 25, 12);
const kept = (id: string, kind: Kept["kind"], look: string, title: string, fields: Kept["fields"], earlier: Kept["earlier"] = []): Kept => ({ id, kind, look, title, fields, at: NOW, earlier });

/** made up, every one: none of these is or was a real key, name or address */
export const CARDS: Kept[] = [
  kept("c1", "key", "claude", "Claude, lab agents", [line("API key", "example-not-a-key-1", true), line("Account", "lab@example.com")], [{ at: NOW - 40 * DAY, fields: [line("API key", "example-old-key-1", true)] }]),
  kept("c2", "key", "chatgpt", "ChatGPT", [line("API key", "example-not-a-key-2", true), line("Account", "lab@example.com")]),
  kept("c3", "key", "gemini", "Gemini", [line("API key", "example-not-a-key-3", true), line("Account", "studio")]),
  kept("c4", "key", "jev", "Jev", [line("API key", "example-not-a-key-4", true)]),
  kept("c5", "service", "supabase", "Supabase, workshop", [line("Project URL", "https://workshop.example.com"), line("Publishable key", "example-publishable"), line("Secret key", "example-not-a-key-5", true), line("Database password", "example-password-1", true)]),
  kept("c6", "computer", "computer", "Bench computer", [line("Password", "example-password-2", true), line("User", "bench"), line("Address", "bench.example")]),
  kept("c7", "phone", "phone", "Shop iPhone", [line("Passcode", "example-passcode", true), line("Apple Account", "shop@example.com"), line("Apple password", "example-password-3", true)]),
];

export interface Pretend {
  is?: VaultState["is"];
  tune?: number[] | null;
  cards?: Kept[];
  passkeys?: string[];
  mail?: string | null;
  device?: "computer" | "phone";
  drives?: Drive[];
  /** its file is damaged: until a copy takes its place */
  damaged?: boolean;
  /** for a check: what a copy would have put on the clipboard */
  onCopy?: (text: string) => void;
}

export function pretendVault(p: Pretend = {}): VaultDoor {
  const phone = p.device === "phone";
  let is = p.is ?? "none";
  let tune = p.tune ?? null;
  let cards = structuredClone(p.cards ?? []);
  let passkeys = (p.passkeys ?? []).map((name, i) => ({ id: `p${i}`, name, at: NOW }));
  let mail = p.mail ?? null;
  let arrived = mail !== null;
  let face = false;
  let after = 5;
  let wrong = 0;
  let n = 100;
  const drives = structuredClone(p.drives ?? []);
  const fns = new Set<(what: "locked" | "cards" | "drives") => void>();
  const no = (code: string, says: string) => Promise.reject({ code, says });
  const find = (id: string) => cards.find((c) => c.id === id)!;
  const text = (id: string, i: number, earlier?: number) => (earlier ? find(id).earlier.find((e) => e.at === earlier)!.fields : find(id).fields)[i].value;
  let damaged = p.damaged ?? false;
  let recovery = is !== "none";
  // a check's stand-in for a computer that was left alone
  if (typeof window !== "undefined")
    window.addEventListener("vault-demo-lock", () => {
      if (is !== "open") return;
      is = "locked";
      for (const f of fns) f("locked");
    });
  const RECOVERY = "0000-EXAM-P1E0-0000-0000-0000-0000-0000";
  return {
    state: async () => ({
      is, trouble: damaged ? "The vault's file is damaged." : null, damaged, recovery, carried: false,
      ways: { canHaveTune: true, tune: tune?.length ?? null, tuneShut: false, waitMs: 0, mail, mailArrived: arrived, face },
      passkeys: [...passkeys], canPasskey: !phone, canFace: phone, hasDrives: !phone, appGoesAlong: !phone, lockAfter: after,
    }),
    create: async (t) => ((tune = t), (is = "open"), RECOVERY),
    tuneOpen: async (t) => {
      if (t.join() !== tune?.join()) return no("refused", "That didn't open it.");
      wrong = 0;
      is = "open";
    },
    tuneSet: async (t) => void (tune = t),
    passkeyOpen: async () => void (is = "open"),
    passkeyAdd: async (name) => void (passkeys = [...passkeys, { id: `p${n++}`, name, at: NOW }]),
    passkeyRemove: async (id) => void (passkeys = passkeys.filter((k) => k.id !== id)),
    faceOpen: async () => void (is = "open"),
    faceSet: async (on) => void (face = on),
    recoveryOpen: async (c) => (c.trim() === RECOVERY ? void (is = "open") : no(++wrong ? "slip" : "slip", "That code has a slip in it: check it against the original.")),
    recoveryNew: async () => RECOVERY,
    recoveryKeep: async () => void (recovery = true),
    mailMake: async (to) => ((mail = to), (arrived = false), "This is only pretend: no email was written."),
    mailOpen: async () => ((arrived = true), void (is = "open")),
    mailForget: async () => void (mail = null),
    lock: async () => void (is = "locked"),
    touch: async () => {},
    lockAfter: async (m) => void (after = m),
    cards: async () => cards.map((c) => ({ ...c, fields: c.fields.map((f) => ({ label: f.label, secret: f.secret, value: f.secret ? null : f.value, set: f.value !== "" })), earlier: c.earlier.map((e) => e.at) })),
    save: async (card) => {
      const was = card.id ? find(card.id) : null;
      if (was && was.at !== card.at) return no("error", "The card changed meanwhile. Open it again.");
      const fields = card.fields.map((f) => ({ label: f.label, secret: f.secret, value: f.value ?? was!.fields[f.keep!].value }));
      const next: Kept = { id: card.id ?? `n${n++}`, kind: card.kind, look: card.look, title: card.title, fields, at: Date.now(), earlier: was ? [{ at: was.at, fields: was.fields }, ...was.earlier] : [] };
      cards = was ? cards.map((c) => (c.id === was.id ? next : c)) : [next, ...cards];
      return next.id;
    },
    front: async (id) => void (cards = [find(id), ...cards.filter((c) => c.id !== id)]),
    remove: async (id) => void (cards = cards.filter((c) => c.id !== id)),
    reveal: async (id, i, earlier) => text(id, i, earlier),
    copy: async (id, i, earlier) => (p.onCopy?.(text(id, i, earlier)), 45),
    drives: async () => structuredClone(drives),
    drivePut: async (root, withApp) => void Object.assign(drives.find((d) => d.root === root)!, { vault: "ours", app: withApp, level: { at: NOW, says: null } }),
    driveSync: async () => ({ taken: 1, given: 2 }),
    driveJoin: async () => (damaged ? void (damaged = false) : no("refused", "That didn't open it.")),
    export: async () => new Uint8Array(),
    take: async () => ((damaged = false), { taken: 0, given: 0 }),
    on: (fn) => (fns.add(fn), () => void fns.delete(fn)),
  };
}
