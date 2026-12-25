/**
 * Whom I've invited into which huddle, and what they answered (inviteLogic.ts). Kept on this device, so the lobby, the
 * call tray and a reload all say the same; an answer arrives as a change to the ping's message on the chat socket.
 */

import { useEffect, useSyncExternalStore } from "react";
import type { ChatMessage } from "@foundation/protocol";
import { chatApi } from "../chat/server";
import { getChat, onChatEvent } from "../chat/model";
import { toldOf } from "../chat/reach";
import { chatCan } from "../chat/serverLogic";
import { answerOf, INVITE_MS, type Invite } from "./inviteLogic";

/** `<board>/<portal>/<person>` → their invitation */
type Invites = Record<string, Invite & { name: string }>;

const KEY = (me: string) => `foundation-huddle-invites:${me}`;
const NONE: Invites = {};
let all: Invites = NONE;
let owner = "";
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function keep(next: Invites) {
  all = next;
  try {
    localStorage.setItem(KEY(owner), JSON.stringify(all));
  } catch { /* private window */ }
  emit();
}

function open(me: string) {
  if (me === owner) return;
  owner = me;
  all = NONE;
  try {
    const kept = JSON.parse(localStorage.getItem(KEY(me)) ?? "{}") as Invites;
    all = Object.fromEntries(Object.entries(kept).filter(([, i]) => i && typeof i.message === "string" && Date.now() - i.at < INVITE_MS));
  } catch { /* not ours: start again */ }
  emit();
  // what was answered while this window was closed
  for (const i of Object.values(all))
    void chatApi<{ messages: ChatMessage[] }>(`/api/chat/channels/${encodeURIComponent(i.channel)}/messages?before=${i.seq + 1}&limit=1`)
      .then(({ messages }) => messages.forEach(heard), () => {});
}

function heard(m: ChatMessage) {
  const hit = Object.entries(all).find(([, i]) => i.message === m.id);
  if (!hit) return;
  const [key, invite] = hit;
  if (m.deletedAt) return keep(Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)));
  const answer = answerOf(m, invite.name);
  if (answer !== invite.answer) keep({ ...all, [key]: { ...invite, answer } });
}
onChatEvent((ev) => { if (ev.t === "message-changed") heard(ev.message); });

/** when to ask how it reached them: once their devices were told, and once the email a window's owner gets has gone */
const ASK_AFTER = [2_500, 12_000, 70_000];

function follow(key: string) {
  const s = getChat();
  if (!chatCan(s.remote, s.features, "reach")) return;
  for (const ms of ASK_AFTER)
    setTimeout(() => {
      const mine = all[key];
      if (!mine || mine.answer) return;
      void toldOf(mine.message).then((people) => {
        const told = people[0]?.state;
        if (told && all[key]?.message === mine.message && all[key].told !== told) keep({ ...all, [key]: { ...all[key], told } });
      }, () => {});
    }, ms);
}

export function rememberInvite(board: string, portal: string, who: { id: string; name: string }, m: ChatMessage) {
  open(getChat().me?.id ?? "");
  keep({ ...all, [`${board}/${portal}/${who.id}`]: { name: who.name, message: m.id, channel: m.channel, seq: m.seq, at: m.createdAt } });
  follow(`${board}/${portal}/${who.id}`);
}

/** my invitations into one huddle, by person */
export function useInvites(board: string, portal: string, me: string | undefined): (person: string) => Invites[string] | undefined {
  useEffect(() => { if (me) open(me); }, [me]);
  const now = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => all);
  return (person) => (me && me === owner ? now[`${board}/${portal}/${person}`] : undefined);
}
