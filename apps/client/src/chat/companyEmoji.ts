/**
 * The company's own emoji on this page (`:shipit:`): the list from the server, and how a name becomes its picture in a
 * message's words, a reaction, a completion and the picker. A chat server that has none keeps the text.
 *
 * Nothing announces a new one. A name nobody here knows is looked up when it is first drawn, so a message with an emoji
 * added a moment ago draws it.
 */

import { useEffect, useSyncExternalStore } from "react";
import { companyEmojiSrc, type CompanyEmoji } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { QUICK_FIRST } from "./emojiUse";
import { getChat } from "./model";
import { CHAT_REMOTE, chatApi } from "./server";
import { chatCan } from "./serverLogic";
import { NAMED } from "./companyEmojiText";

export const companyEmojiHere = () => !FLOWFORM && chatCan(CHAT_REMOTE, getChat().features, "company-emoji");

let known: ReadonlyMap<string, CompanyEmoji> = new Map();
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const keep = (list: CompanyEmoji[]) => {
  known = new Map(list.map((e) => [e.name, e]));
  subs.forEach((f) => f());
};

export function loadCompanyEmoji(): Promise<void> {
  if (!companyEmojiHere()) return Promise.resolve();
  return (loading ??= chatApi<{ emoji: CompanyEmoji[] }>("/api/chat/emoji")
    .then((r) => keep(r.emoji))
    .finally(() => (loading = null)));
}

const asked = new Map<string, number>();
const AGAIN = 60_000;
/** names in a text that nobody here knows: asked about once a minute at most, each */
function look(names: string[]) {
  const now = Date.now();
  const fresh = names.filter((n) => !known.has(n) && now - (asked.get(n) ?? 0) > AGAIN);
  if (!fresh.length) return;
  for (const n of fresh) asked.set(n, now);
  void loadCompanyEmoji().catch(() => {});
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
const now = () => known;
/** every one by its name, the archived ones too; `text`: words about to be drawn, whose unknown names are looked up */
export function useCompanyEmoji(text = ""): ReadonlyMap<string, CompanyEmoji> {
  const map = useSyncExternalStore(subscribe, now, now);
  useEffect(() => {
    if (text.includes(":") && companyEmojiHere()) look([...text.matchAll(NAMED)].map((m) => m[1]));
  }, [text]);
  return map;
}
export const companyEmojiNow = now;
/** those offered: not archived */
export const offered = (map: ReadonlyMap<string, CompanyEmoji>): CompanyEmoji[] => [...map.values()].filter((e) => e.archivedAt === null);

/** the quick reactions, with none that was removed or is only on another server */
export function quickHere(often: string[], map: ReadonlyMap<string, CompanyEmoji>): string[] {
  const ok = (c: string) => !c.startsWith(":") || map.get(c.slice(1, -1))?.archivedAt === null;
  if (often.every(ok)) return often;
  const spare = QUICK_FIRST.filter((c) => !often.includes(c));
  return often.map((c) => (ok(c) ? c : spare.shift()!));
}

/** the picture a file is made into: a still one cut square from its middle, one that moves as it is with its first frame */
export interface EmojiPicture {
  picture: string;
  still?: string;
  /** what it will look like, for the dialog */
  preview: string;
}

const SIDE = 128;

async function base64(b: Blob): Promise<string> {
  const url = await new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(new Error("That file couldn't be read"));
    r.readAsDataURL(b);
  });
  return url.slice(url.indexOf(",") + 1);
}

async function squared(file: Blob): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => {
    throw new Error("That isn't a picture this browser can read");
  });
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = Math.min(SIDE, side);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
  img.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("That picture couldn't be made square"))), "image/png"));
}

/** whether a file holds more than one frame (the browser's own decoder; one without it takes a GIF to move) */
async function animated(file: Blob): Promise<boolean> {
  if (!/^image\/(gif|webp|png|apng)$/.test(file.type)) return false;
  const Decoder = (window as unknown as { ImageDecoder?: new (o: { data: ArrayBuffer; type: string }) => { tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }; completed: Promise<void>; close(): void } }).ImageDecoder;
  if (!Decoder) return file.type === "image/gif";
  const d = new Decoder({ data: await file.arrayBuffer(), type: file.type });
  try {
    await d.tracks.ready;
    await d.completed;
    return (d.tracks.selectedTrack?.frameCount ?? 1) > 1;
  } catch {
    return false;
  } finally {
    d.close();
  }
}

export async function emojiPicture(file: File, max: number): Promise<EmojiPicture> {
  if (!file.type.startsWith("image/")) throw new Error("An emoji is a picture: a PNG, a GIF or a WebP");
  const still = await squared(file);
  if (!(await animated(file))) return { picture: await base64(still), preview: URL.createObjectURL(still) };
  if (file.size > max) throw new Error(`A moving emoji is at most ${max / 1024} KB, and this is ${Math.ceil(file.size / 1024)} KB`);
  return { picture: await base64(file), still: await base64(still), preview: URL.createObjectURL(file) };
}

export async function addCompanyEmoji(name: string, p: EmojiPicture, requestId: string): Promise<CompanyEmoji> {
  const { emoji } = await chatApi<{ emoji: CompanyEmoji }>("/api/chat/emoji", { method: "POST", json: { name, picture: p.picture, ...(p.still ? { still: p.still } : {}), request_id: requestId } });
  keep([...[...known.values()].filter((e) => e.id !== emoji.id), emoji]);
  return emoji;
}

export async function setCompanyEmojiAway(e: CompanyEmoji, away: boolean): Promise<void> {
  const { emoji } = await chatApi<{ emoji: CompanyEmoji }>(`/api/chat/emoji/${encodeURIComponent(e.id)}/${away ? "archive" : "restore"}`, { method: "POST", json: away ? { confirm: true } : {} });
  keep([...known.values()].map((x) => (x.id === emoji.id ? emoji : x)));
}

export { companyEmojiSrc };
