/**
 * A conversation with Claude kept between one ask and the next (agent.ts `runApi`), in a shape the API takes back.
 *
 * Claude's reasoning blocks are good only in the conversation that made them: the same model, the same instructions
 * and tools, and every earlier message as it was. The API refuses the request otherwise (Claude Opus 5.6 for every
 * account). So while nothing before them has changed they go back untouched, and when something has (older turns fell
 * off, the instructions or the model are others now) the reasoning is taken out and the words, the calls and their
 * answers stay.
 */

import type Anthropic from "@anthropic-ai/sdk";

type Message = Anthropic.MessageParam;

export interface Kept {
  /** what the messages were said under: the model, the instructions and the tools */
  under: string;
  messages: Message[];
}

const has = (m: Message, type: string) => typeof m.content !== "string" && m.content.some((b) => b.type === type);
/** a turn starts at what a person asked, never at a tool's answer */
const asks = (m: Message) => m.role === "user" && !has(m, "tool_result");

const MADE_THERE = new Set(["thinking", "redacted_thinking", "fallback"]);
function withoutReasoning(messages: Message[]): Message[] {
  return messages.flatMap((m) => {
    if (m.role !== "assistant" || typeof m.content === "string") return [m];
    const content = m.content.filter((b) => !MADE_THERE.has(b.type));
    return content.length ? [{ ...m, content }] : [];
  });
}

/** what was kept, to go on from under these instructions: a list of its own, so a run that fails leaves the kept one be */
export function resume(kept: Kept | undefined, under: string): Message[] {
  if (!kept) return [];
  return kept.under === under ? [...kept.messages] : withoutReasoning(kept.messages);
}

/** what to keep of a run, however it ended: calls nothing answered go, and beyond `max` messages whole turns fall off the front (the newest always stays) */
export function keep(messages: Message[], under: string, max: number): Kept {
  let to = messages.length;
  while (to && (messages[to - 1].role === "assistant" ? !messages[to - 1].content.length || has(messages[to - 1], "tool_use") : false)) to--;
  const whole = messages.slice(0, to);
  let from = 0;
  while (whole.length - from > max) {
    const next = whole.findIndex((m, i) => i > from && asks(m));
    if (next < 0) break;
    from = next;
  }
  return { under, messages: from ? withoutReasoning(whole.slice(from)) : whole };
}
