/**
 * Where someone invited to a huddle stands, from what is known (DESIGN.md, "The people of a huddle stand on its
 * frame"): the ping that asked them, and their own answer to it, which is their reaction on that message. Nothing
 * here guesses: until they answer or walk in, they are invited.
 */

import type { ChatMessage, ReachTold } from "@foundation/protocol";
import type { Standing } from "./Together";

/** the two answers an invitation takes, as the reaction each is kept as */
export const ANSWERS = { accepted: "👍", declined: "👎" } as const;
export type Answer = keyof typeof ANSWERS;

export interface Invite {
  /** the ping's message, and where it is */
  message: string;
  channel: string;
  seq: number;
  at: number;
  answer?: Answer;
  /** how it reached them, as the server says */
  told?: ReachTold["state"];
}

/** an invitation is about now: after this it is neither asked nor shown */
export const INVITE_MS = 12 * 3600_000;

/** what `who` answered on this message; undefined while they haven't, or where a namesake makes it unclear who did */
export function answerOf(m: Pick<ChatMessage, "reactions" | "author">, who: string): Answer | undefined {
  if (m.author.name === who) return undefined;
  const said = (a: Answer) => m.reactions.some((r) => r.emoji === ANSWERS[a] && r.by.includes(who));
  return said("accepted") ? "accepted" : said("declined") ? "declined" : undefined;
}

export function standingOf(invite: Invite | undefined, sending: boolean): Standing {
  if (sending) return "sending";
  return invite ? (invite.answer ?? "invited") : "invite";
}

/** is this message an invitation I can answer: a recent link to a huddle's card that someone else sent me */
export function isInvitation(m: ChatMessage, me: string | undefined, now: number): boolean {
  const card = m.place?.card;
  return Boolean(me) && m.type === "link" && !m.deletedAt && card?.kind === "panel" && card.panel === "huddle" &&
    m.author.kind === "person" && m.author.id !== me && now - m.createdAt < INVITE_MS;
}
