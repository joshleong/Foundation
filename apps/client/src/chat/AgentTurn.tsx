/**
 * Under an agent's message, what a person can do about it: stop it while it works, ask again when it was stopped or
 * failed, and press one of the answers when it asks something. The states are the server's (`ChatMessage.turn` and
 * `ask`, apps/server/src/chatagents.ts); a pressed answer is posted as the person's own message.
 */

import { useState } from "react";
import type { ChatMessage } from "@foundation/protocol";
import "./agentturn.css";

export interface AgentTurnActions {
  stopTurn?(m: ChatMessage): Promise<unknown>;
  askAgain?(m: ChatMessage): Promise<unknown>;
  answerAsk?(m: ChatMessage, choice: string): Promise<unknown>;
}

export function AgentTurn({ m, me, actions }: { m: ChatMessage; me?: string; actions?: AgentTurnActions }) {
  const [busy, setBusy] = useState("");
  const [why, setWhy] = useState("");
  if (m.deletedAt || (!m.turn && !m.ask)) return null;
  const press = (id: string, what?: Promise<unknown>) => {
    if (!what) return;
    setBusy(id);
    setWhy("");
    void what.catch((e: Error) => setWhy(e.message)).finally(() => setBusy(""));
  };
  const { turn, ask } = m;
  const stop = turn?.state === "working" && actions?.stopTurn;
  const again = turn && turn.by === me && !turn.again && (turn.state === "error" || turn.state === "stopped") && actions?.askAgain;
  if (!stop && !again && !ask) return null;
  return (
    <div className="chat-turn" data-turn={turn?.state} data-ask={ask ? (ask.answered ? "answered" : "open") : undefined}>
      {ask && !ask.answered && (
        <div className="chat-turn-row" role="group" aria-label={`Answer ${m.author.name}`}>
          {ask.choices.map((c) => (
            <button key={c} type="button" className="f-pill" disabled={!!busy || !actions?.answerAsk} aria-busy={busy === c} onClick={() => press(c, actions?.answerAsk?.(m, c))} data-ask-choice={c}>
              {c}
            </button>
          ))}
        </div>
      )}
      {ask?.answered && (
        <p className="chat-turn-said">
          {ask.answered.by === me ? "You" : ask.answered.name} chose <b>{ask.answered.choice}</b>
        </p>
      )}
      {stop && (
        <button type="button" className="f-pill" disabled={!!busy} onClick={() => press("stop", stop(m))} aria-label={`Stop ${m.author.name}`} data-turn-stop>
          Stop
        </button>
      )}
      {again && (
        <button type="button" className="f-pill" disabled={!!busy} onClick={() => press("again", again(m))} data-turn-again>
          Ask again
        </button>
      )}
      {why && (
        <p className="chat-turn-said" role="alert">
          {why}
        </p>
      )}
    </div>
  );
}
