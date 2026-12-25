/** Where someone invited to a huddle stands: only what the ping and their own answer to it say. Pure: no browser. */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChatMessage } from "@foundation/protocol";
import { answerOf, INVITE_MS, isInvitation, standingOf, type Invite } from "../src/panels/inviteLogic";

const now = 1_800_000_000_000;
const ping = (reactions: ChatMessage["reactions"] = [], over: Partial<ChatMessage> = {}) =>
  ({
    id: "m1", channel: "c1", seq: 4, type: "link", text: "", createdAt: now - 1000, reactions,
    author: { kind: "person", id: "u_ada", name: "Ada Lovelace" },
    place: { board: "b", card: { kind: "panel", panel: "huddle", name: "Review", at: now } },
    ...over,
  }) as unknown as ChatMessage;

test("an answer is the invited person's own reaction, never anyone else's", () => {
  assert.equal(answerOf(ping(), "Kai Moreno"), undefined);
  assert.equal(answerOf(ping([{ emoji: "👍", by: ["Kai Moreno"] }] as never), "Kai Moreno"), "accepted");
  assert.equal(answerOf(ping([{ emoji: "👎", by: ["Kai Moreno"] }] as never), "Kai Moreno"), "declined");
  assert.equal(answerOf(ping([{ emoji: "👍", by: ["Ada Lovelace"] }] as never), "Kai Moreno"), undefined);
  assert.equal(answerOf(ping([{ emoji: "🎉", by: ["Kai Moreno"] }] as never), "Kai Moreno"), undefined);
  // the inviter's namesake: whose reaction it is can't be told, so nothing is claimed
  assert.equal(answerOf(ping([{ emoji: "👍", by: ["Ada Lovelace"] }] as never), "Ada Lovelace"), undefined);
});

test("nothing is claimed before it is known", () => {
  const sent: Invite = { message: "m1", channel: "c1", seq: 4, at: now };
  assert.equal(standingOf(undefined, false), "invite");
  assert.equal(standingOf(undefined, true), "sending");
  assert.equal(standingOf(sent, false), "invited");
  assert.equal(standingOf({ ...sent, answer: "accepted" }, false), "accepted");
  assert.equal(standingOf({ ...sent, answer: "declined" }, true), "sending");
});

test("only a recent link to a huddle, from another person, asks for an answer", () => {
  assert.ok(isInvitation(ping(), "u_kai", now));
  assert.ok(!isInvitation(ping(), "u_ada", now), "my own");
  assert.ok(!isInvitation(ping(), undefined, now));
  assert.ok(!isInvitation(ping([], { createdAt: now - INVITE_MS }), "u_kai", now), "long over");
  assert.ok(!isInvitation(ping([], { author: { kind: "agent", id: "Wren", name: "Wren" } } as never), "u_kai", now));
  assert.ok(!isInvitation(ping([], { place: { board: "b", card: { kind: "note", name: "n", at: now } } } as never), "u_kai", now));
});
