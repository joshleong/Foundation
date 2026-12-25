/**
 * ChatForm's own pictures: the emoji a company adds (`:shipit:`), the GIFs a person keeps, and where a file in a
 * conversation was put on a grid. Rules of who may do what are the server's (apps/server/src/chatemoji.ts, chatgifs.ts).
 */

import type { ChatFile } from "./chat.ts";

// ---------------------------------------------------------------- company emoji

/** a `:name:` picture someone here added. An archived one is offered to nobody, and still drawn where it was used */
export interface CompanyEmoji {
  id: string;
  name: string;
  /** who added it */
  by: { id: string; name: string };
  createdAt: number;
  /** it moves: a still of it is served with `?still=1`, for a reader who asks for less motion */
  animated: boolean;
  archivedAt: number | null;
}

/** one picture's bytes, at most (a still one is cut to 128 px before it is sent; this holds a small GIF) */
export const COMPANY_EMOJI_BYTES = 256 * 1024;
export const COMPANY_EMOJI_SIDE = 512;
export const COMPANY_EMOJI_NAME = /^[a-z0-9][a-z0-9_+-]{1,31}$/;

/** a name as it is typed, made into one: "Ship it!" → "ship_it"; "" when nothing of it is left */
export function companyEmojiName(raw: string): string {
  const n = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+-]+/g, "_")
    .replace(/^[_+-]+|_+$/g, "")
    .slice(0, 32);
  return COMPANY_EMOJI_NAME.test(n) ? n : "";
}

export const companyEmojiSrc = (id: string, still = false): string => `/api/chat/emoji/${encodeURIComponent(id)}/picture${still ? "?still=1" : ""}`;

/**
 * A GIF on this person's shelf (apps/server/src/chatgifs.ts): one they kept, or one in a conversation they can read.
 * The same picture sent five times is on it once, as it was last sent.
 */
export interface ChatGif {
  file: ChatFile;
  /** what was said with it, as much as a line holds; "" when nothing was */
  words: string;
  /** who sent it, and where; null when it is on no message they can read (they put it up themselves) */
  from: { message: string; channel: { id: string; name: string }; by: string } | null;
  at: number;
  /** they kept it */
  kept: boolean;
}

/** A grid a chat file was put on (apps/server/src/chatplaces.ts), of those this person can see: the card that shows it */
export interface ChatFilePlace {
  board: string;
  name: string;
  card: string;
}

/** A message this person can read that carries the same file as a card on a grid */
export interface ChatFileSaid {
  message: string;
  channel: { id: string; name: string };
  seq: number;
  by: string;
  at: number;
}
