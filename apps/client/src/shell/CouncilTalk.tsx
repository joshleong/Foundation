/**
 * The agents panel's Council tab (2026-11-17): the long conversation with a council. On the grid the
 * council is only its figures, and a line under the one you roll over; here is where you write to all
 * of them (or the ones you pick), see what you've said, and see how each is answering: what it's doing
 * right now, and a way into its own session where the full reply is.
 *
 * 2026-11-27 (plan council-replies-in-panel): the conversation is the server's (council.ts), so it survives a
 * reload and everyone on the grid sees it. Under each line, each agent's answer, as the reader may have it:
 * an agent whose run read beyond the grid answers its person alone, and others are told so.
 *
 * It follows the council that's up (a section's, or the grid's); with none up, it is the grid's.
 */

import { useMemo, useState } from "react";
import type { CouncilSession } from "@foundation/protocol";
import { startCouncilSession, stopCouncilSession, useCouncilSessions, type SessionPlan } from "../lib/councilSessions";
import { ConveneSheet, SessionThread } from "../characters/CouncilSession";
import { placeOf, useCouncilLines, useCouncilOpen, useSaid, type CouncilLine, type CouncilReply, type CouncilScope } from "../lib/councilOpen";
import { useActiveBoard } from "./Presence";
import { CouncilComposeButton, SayBox, sayToCouncil, useCouncilComposer, useCouncilSeats, type CouncilSeat } from "../characters/Council";
import { ProviderMark } from "../characters/providers";
import { openSession, setUi, toast } from "../state/ui";
import { selectSeat } from "../lib/councilOpen";

const GRID: CouncilScope = { kind: "board" };

export function CouncilTalk({ viewer }: { viewer: boolean }) {
  const open = useCouncilOpen();
  const scope = open ?? GRID;
  const { seats, title, sectionId } = useCouncilSeats(scope);
  const said = useSaid();
  const board = useActiveBoard();
  const place = placeOf(scope);
  const kept = useCouncilLines(board?.boardId ?? null, place);
  const { sessions, plan } = useCouncilSessions(board?.boardId ?? null, place);
  // what this window said that the server hasn't answered with yet: shown at once, as sent
  const lines = useMemo(() => {
    const recent = said.filter((s) => s.place === place && !kept.lines.some((l) => l.mine && l.text === s.text && Math.abs(l.at - s.at) < 120_000));
    return [...kept.lines, ...recent.map((s): CouncilLine => ({ id: `local-${s.id}`, place, text: s.text, by: "You", mine: true, at: s.at, all: s.all, replies: s.to.map((name) => ({ name, state: "waiting" })) }))];
  }, [kept.lines, said, place]);
  return <CouncilTalkView key={`${board?.boardId}:${board?.user.id}:${place}`} title={title} seats={seats} lines={lines} viewer={viewer} onSay={(text, to, all) => sayToCouncil(scope, text, to, all, sectionId ? { id: sectionId, name: title } : null)} onAdd={() => setUi({ agentsTab: "add" })} onAbout={(s) => (selectSeat(s.id, true), setUi({ agentInfo: true }))} onSession={(id, name) => openSession({ id, kind: "agent", title: name })} sessions={sessions} plan={plan} onConvene={board ? (ask, n) => startCouncilSession(board.boardId, place, ask, n).then(() => undefined) : undefined} onStop={board ? (id) => void stopCouncilSession(board.boardId, id).catch((e: Error) => toast(e.message, "bad")) : undefined} />;
}

interface ViewProps {
  title: string;
  seats: CouncilSeat[];
  lines: CouncilLine[];
  viewer: boolean;
  onSay?: (text: string, to: CouncilSeat[], all: boolean) => void;
  onAdd?: () => void;
  onAbout?: (seat: CouncilSeat) => void;
  /** open an agent's session (only the line's author gets one) */
  onSession?: (session: string, name: string) => void;
  /** the council's sessions in dialog (councilsession.ts), each shown under the line it was asked as */
  sessions?: CouncilSession[];
  /** who would play what, and how many runs a session takes: what the convene sheet says before the press */
  plan?: SessionPlan | null;
  onConvene?: (ask: string, maxTurns: number) => Promise<void>;
  onStop?: (session: string) => void;
}

/** what a reply says while it has no words of its own */
function replyState(r: CouncilReply, seat: CouncilSeat | undefined): string {
  if (r.state === "elsewhere") return "answers in its own thread";
  if (r.state === "none") return "finished without a word back";
  if (r.state === "waiting") return seat?.offline ? "isn't connected" : "is taking it";
  return seat?.status === "working" && seat.doing ? seat.doing : "is working on it";
}

export function CouncilTalkView({ title, seats, lines, viewer, onSay, onAdd, onAbout, onSession, sessions = [], plan, onConvene, onStop }: ViewProps) {
  const said = lines;
  const composer = useCouncilComposer();
  const [convening, setConvening] = useState(false);
  const [starting, setStarting] = useState(false);
  const running = sessions.some((s) => !["done", "stopped", "failed"].includes(s.state));
  // who the next line goes to; none picked: all of them
  const [picked, setPicked] = useState<string[]>([]);
  const to = useMemo(() => (picked.length ? seats.filter((s) => picked.includes(s.id)) : seats), [picked, seats]);
  const missing = picked.length > 0 && !to.length;
  const toWords = missing ? "Select recipients" : !seats.length ? "Claude" : to.length === seats.length ? (seats.length === 1 ? seats[0].name : `all ${seats.length}`) : to.map((s) => s.name).join(", ");
  return (
    <div className="council-talk" data-council-talk>
      <div className="council-talk-who">
        <div className="council-talk-title">
          Council <i>· {title}</i>
        </div>
        <div className="council-talk-seats">
          {seats.map((s) => (
            <button key={s.id} type="button" className={`council-talk-seat${picked.includes(s.id) ? " is-on" : ""}${s.offline ? " is-offline" : ""}`} aria-pressed={picked.includes(s.id)} data-tip={s.offline ? `Not connected${s.why ? `: ${s.why}` : ""}` : picked.includes(s.id) ? "Speaking to it · press to speak to all again" : `Speak to ${s.name} only`} onClick={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}>
              <ProviderMark provider={s.provider} size={20} />
              <span>{s.name}</span>
            </button>
          ))}
          {!viewer && onAdd && (
            <button type="button" className="council-talk-seat" onClick={onAdd} data-council-talk-add>
              ＋ Add an agent
            </button>
          )}
        </div>
      </div>

      <div className="council-talk-log">
        {!said.length && (
          <p className="council-talk-empty">
            {viewer ? "No messages yet." : seats.length > 1 ? "Message the whole council or pick names above to narrow the conversation." : seats.length ? `Send ${seats[0].name} the first message.` : "Add an agent or message Claude to get started."}
          </p>
        )}
        {said.map((m) => (
          <div key={m.id} className="council-talk-turn" data-council-line={m.id}>
            <div className={`council-talk-said${m.mine ? "" : " is-theirs"}`}>
              <small>
                {m.mine ? "" : `${m.by} · `}To {m.all && m.replies.length > 1 ? `all ${m.replies.length}` : m.replies.map((r) => r.name).join(", ")} · {new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </small>
              {m.text}
            </div>
            {sessions
              .filter((s) => s.line === m.id)
              .map((s) => (
                <SessionThread key={s.id} session={s} onStop={onStop ? () => onStop(s.id) : undefined} onSession={onSession} />
              ))}
            {m.replies.map((r, i) => {
              const seat = seats.find((s) => s.name === r.name);
              const words = r.state === "answered" && r.text;
              return (
                <div key={`${r.name}-${i}`} className={`council-talk-reply is-${r.state}${r.withheld ? " is-withheld" : ""}`} data-council-reply={r.name}>
                  <ProviderMark provider={seat?.provider ?? "claude"} size={20} />
                  <div>
                    {seat && onAbout ? (
                      <button type="button" className="council-talk-who-btn" onClick={() => onAbout(seat)} data-tip={`About ${r.name}`}>
                        {r.name}
                      </button>
                    ) : (
                      <b>{r.name}</b>
                    )}{" "}
                    {words ? <p className="council-talk-words">{r.text}</p> : r.withheld ? <span className="council-talk-withheld">{r.withheld}</span> : <span className="council-talk-state">{replyState(r, seat)}</span>}
                    {r.session && onSession && (
                      <button type="button" className="council-talk-open" onClick={() => onSession(r.session!, r.name)}>
                        Session
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {!viewer && onSay && (
        <div className="council-talk-foot">
          {convening && plan && onConvene && (
            <ConveneSheet
              plan={plan}
              busy={starting}
              onClose={() => setConvening(false)}
              onStart={(ask, n) => {
                setStarting(true);
                void onConvene(ask, n)
                  .then(() => setConvening(false))
                  .catch((e: Error) => toast(e.message, "bad"))
                  .finally(() => setStarting(false));
              }}
            />
          )}
          <div className="council-talk-to-row">
            {missing ? (
              <button type="button" className="f-pill" onClick={() => setPicked([])}>Reset recipients</button>
            ) : (
              <span className="council-talk-to" data-council-talk-to title={toWords}>
                To {toWords}
              </span>
            )}
            {onConvene && plan && seats.length > 0 && (
              <button type="button" className="f-pill council-convene" disabled={running} aria-expanded={convening} onClick={() => {
                composer.setOpen(false);
                setConvening((c) => !c);
              }} data-council-convene data-tip={running ? "A session is running on this council" : "Convene the council: the lead frames it, a challenger attacks it, builders build, a reviewer checks it"}>
                Convene
              </button>
            )}
            {!convening && !missing && (
              <CouncilComposeButton panel composer={composer} to={to.length > 1 && to.length === seats.length ? `${toWords} council members` : toWords} />
            )}
          </div>
          {composer.open && !missing && (
            <SayBox composer={composer} focus label={`Message ${toWords}`} placeholder="Write a message…" onSay={(t) => onSay(t, to, to.length === seats.length)} />
          )}
        </div>
      )}
    </div>
  );
}
