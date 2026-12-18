/**
 * An agent, on the right (2026-11-15): opened by ⓘ on a council. It shows the seat that's selected
 * there (or the first): the character head to toe, whose model it is, the service it's connected to
 * and whether that runs in the cloud or on this computer, what it's doing, what it did here lately,
 * and a box to write to it alone. A floor pane like search and the agents list: it takes their place,
 * and the council moves over to stay in the middle of what's left.
 *
 * 2026-11-25 (Josh): pointing at an agent shows this pane as a sheet over the grid (nothing under the pointer moves);
 * its profile goes small at the top and its last run takes the room, step by step, with whether it worked (RunTrace).
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { boardMaps, type ActivityEntry } from "@foundation/protocol";
import { useCouncilLines, useCouncilOpen, useCouncilSelection, selectSeat, type CouncilLine } from "../lib/councilOpen";
import { GRID_PLACE, unpostAgent } from "../lib/posted";
import { useCapabilities } from "../lib/capabilities";
import { FLOWFORM } from "../backend/line";
import { FloorEdge } from "../shell/FloorEdge";
import { followCrew, useFollowing } from "../shell/Crew";
import { ago } from "../shell/SidePane";
import { useActiveBoard } from "../shell/Presence";
import { crewAsk, stopSession } from "../state/sessions";
import { getState, subscribe } from "../state/store";
import { WIDTHS, floorInsets, setUi, toast, useUi } from "../state/ui";
import { Avatar } from "./Avatar";
import { SEAT_STATUS, holdPeek, peekAt, useCouncilSeats, usePeek, type CouncilSeat } from "./Council";
import { PROVIDER_NAME, ProviderMark } from "./providers";
import { RunCard } from "./RunCard";
import { Conversation, Composer } from "./AgentConversation";
import { CloudGlyph, ComputerGlyph, EyeGlyph, PenGlyph, PinGlyph, TimeGlyph } from "../shell/glyphs";
import { chooseAvatar, readyCharacters, useRoster } from "./roster";
import { RolePicker } from "./CouncilSession";
import { setSeatRole } from "../lib/councilSessions";

const sectionsOf = () => getState().allSections;

/** the last things this agent did on the open grid, newest first */
function useDid(names: string[]): ActivityEntry[] {
  const board = useActiveBoard();
  const [list, setList] = useState<ActivityEntry[]>([]);
  const key = names.join("\n");
  useEffect(() => {
    if (!board) return;
    const arr = boardMaps(board.doc).activity;
    const read = () =>
      setList(
        arr
          .toArray()
          .filter((e) => e.role === "agent" && names.includes(e.who))
          .slice(-6)
          .reverse(),
      );
    read();
    arr.observe(read);
    return () => arr.unobserve(read);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, key]);
  return list;
}

export function AgentInfoPane() {
  const ui = useUi();
  const scope = useCouncilOpen();
  const peeking = usePeek();
  const kept = useRef<CouncilSeat | null>(null);
  const sheet = !ui.agentInfo && Boolean(peeking);
  const { seats, sectionId } = useCouncilSeats(ui.agentInfo || peeking ? scope : null);
  const selected = useCouncilSelection();
  // with no council up there is nobody to show: the pane goes
  useEffect(() => {
    if (ui.agentInfo && !scope) setUi({ agentInfo: false });
  }, [ui.agentInfo, scope]);
  if ((!ui.agentInfo && !sheet) || !scope || ui.presenting) return null;
  let seat = sheet ? seats.find((s) => s.id === peeking) : (seats.find((s) => selected.includes(s.id)) ?? seats[0]);
  // an agent here for one ask leaves the council when it's done: its pane keeps it, so how it went can be read
  if (seat) kept.current = seat;
  else if (!sheet && kept.current && !kept.current.place) seat = { ...kept.current, status: kept.current.status === "working" ? "done" : kept.current.status, crewId: undefined, doing: undefined, plan: null, thought: undefined };
  if (sheet && !seat) return null;
  return (
    <aside
      className={`agents-pane agent-info floor-pane${sheet ? " is-sheet" : ""}`}
      style={sheet ? { width: ui.agentsW, top: floorInsets(ui).top } : { width: ui.agentsW }}
      aria-label={seat ? `About ${seat.name}` : "About the agent"}
      data-agent-info={seat?.name}
      data-agent-sheet={sheet ? "" : undefined}
      onPointerEnter={sheet ? holdPeek : undefined}
      onPointerLeave={sheet ? () => peekAt(null, 300) : undefined}
    >
      {!sheet && <FloorEdge side="left" value={ui.agentsW} {...WIDTHS.agents} onChange={(w) => setUi({ agentsW: w })} label="The agent's pane" />}
      <header className="agents-head">
        {seat ? "Agent" : "Nobody here"}
        {sheet ? (
          <button
            type="button"
            className="top-btn"
            onClick={() => {
              if (seat) selectSeat(seat.id, true);
              peekAt(null);
              setUi({ agentInfo: true });
            }}
            aria-label="Keep this pane open"
            data-tip="Keep it open"
          >
            ⇥
          </button>
        ) : (
          <button type="button" className="top-btn" onClick={() => setUi({ agentInfo: false })} aria-label="Close agent details" data-tip="Close">
            ✕
          </button>
        )}
      </header>
      {seat ? <AgentInfoBody key={seat.id} seat={seat} seats={seats} sectionId={sectionId} viewer={ui.role === "viewer"} /> : <p className="agents-empty">No agents are on this council yet. ＋ on the council adds one.</p>}
    </aside>
  );
}

export function AgentInfoBody({ seat, seats, sectionId, viewer, still, lines }: { seat: CouncilSeat; seats: CouncilSeat[]; sectionId: string | null; viewer: boolean; still?: boolean; lines?: CouncilLine[] }) {
  const sections = useSyncExternalStore(subscribe, sectionsOf);
  const roster = useRoster();
  const caps = useCapabilities();
  const shared = !FLOWFORM && caps.grids === "sync";
  const locked = viewer || (shared && !caps.gridCouncil);
  const following = useFollowing();
    const did = useDid(useMemo(() => [seat.name, ...(seat.agentName ? [seat.agentName] : [])], [seat.name, seat.agentName]));
  const section = sectionId ? sections[sectionId] : seat.place && seat.place !== GRID_PLACE ? sections[seat.place] : undefined;
  const sec = section ? { id: section.id, name: section.name } : null;
  // a seat with a name of its own wears what was chosen for that name (2026-11-17: two Claudes, two characters)
  const wearName = seat.alias ?? seat.agentName ?? seat.name;
  const ready = readyCharacters(roster);
  // what was said to it on its council and what it said back (council.ts), its last few (plan council-conversation)
  const board = useActiveBoard();
  const place = seat.place && seat.place !== GRID_PLACE ? seat.place : (sectionId ?? "board");
  const kept = useCouncilLines(still || shared ? null : (board?.boardId ?? null), place);
  const talk = useMemo(() => (lines ?? kept.lines).filter((l) => l.replies.some((r) => r.name === seat.name)).slice(-4), [lines, kept.lines, seat.name]);
  const assigned = seat.place ? `${seat.place === GRID_PLACE ? "To the whole grid" : `To ${sections[seat.place]?.name ?? "a section"}`}${seat.postedBy ? `, by ${seat.postedBy}` : ""}` : "Not assigned: it's here for one ask";
  const others = talk.filter((l) => !l.mine);
  return (
    <div className="agent-pane-col">
      <div className="agents-scroll agent-info-body">
        {seats.length > 1 && (
          <div className="agent-info-others" role="tablist" aria-label="The council's agents">
            {seats.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={s.id === seat.id} className={`agent-info-other${s.id === seat.id ? " is-on" : ""}`} style={{ ["--crew" as string]: `var(--color-crew-${s.hue % 6})` }} onClick={() => s.id !== seat.id && selectSeat(s.id, true)}>
                <span className="council-dot" aria-hidden="true" />
                {s.name}
              </button>
            ))}
          </div>
        )}

        {/* her profile (2026-12-09, Josh: "the profile image is clipped off, the pill tags … rendered larger with more
            thoughtful icons … her about information should be in her profile"): the portrait whole, who she is, what she
            is as tags with a mark each, and the facts under them, none of it behind a fold */}
        <section className="agent-profile" style={{ ["--crew" as string]: `var(--color-crew-${seat.hue % 6})` }} data-agent-who>
          <div className="agent-profile-top">
            <div className="agent-profile-figure">
              <Avatar character={seat.character} mood={seat.mood} framing="bust" still={still ?? true} />
            </div>
            <div className="agent-profile-name">
              <b>{seat.name}</b>
              <span>
                {seat.agentName && seat.agentName !== seat.name ? seat.agentName : PROVIDER_NAME[seat.provider]}
                {seat.alias ? `, seated here as ${seat.alias}` : ""}
              </span>
              <span className={`agent-profile-status is-${seat.status}`}>
                <span className="council-dot" aria-hidden /> {shared ? "Shared seat" : SEAT_STATUS[seat.status]}
                {seat.doing && seat.status === "working" ? `: ${seat.doing}` : ""}
              </span>
            </div>
          </div>
          <ul className="agent-tags" aria-label={`What ${seat.name} is`}>
            <li className="agent-tag">
              <ProviderMark provider={seat.provider} where={seat.where} size={16} />
              <span>
                {PROVIDER_NAME[seat.provider]}
                {seat.model ? <code className="agent-info-code">{seat.model}</code> : null}
              </span>
            </li>
            {seat.where && (
              <li className="agent-tag" data-agent-where={seat.where} data-tip={seat.where === "local" ? "Nothing you ask leaves this computer" : "What you ask goes to its service"}>
                {seat.where === "local" ? <ComputerGlyph size={16} /> : <CloudGlyph size={16} />}
                <span>{seat.where === "local" ? "On this computer" : "In the cloud"}</span>
              </li>
            )}
            {seat.tools !== undefined && (
              <li className="agent-tag" data-tip={seat.tools ? "It reads and writes the grid with the grid's tools, under its own cursor" : "It works in a folder of its own; it can't change the grid"}>
                {seat.tools ? <PenGlyph size={16} /> : <EyeGlyph size={16} />}
                <span>{seat.tools ? "Reads and writes the grid" : "Can't change the grid"}</span>
              </li>
            )}
            <li className="agent-tag" data-tip={assigned}>
              <PinGlyph size={16} />
              <span>{seat.place ? (seat.place === GRID_PLACE ? "The whole grid" : (sections[seat.place]?.name ?? "A section")) : "Here for one ask"}</span>
            </li>
          </ul>
          <dl className="agent-info-facts">
            {seat.seatId && seat.place && (
              <>
                <dt className="is-role">Role</dt>
                <dd className="agent-info-role" data-agent-role={seat.role ?? "builder"}>
                  <RolePicker
                    value={seat.role ?? "builder"}
                    disabled={locked}
                    onPick={(r) => {
                      const b = board?.boardId;
                      if (b && r !== (seat.role ?? "builder")) void setSeatRole(b, seat.place!, seat.seatId!, r).catch((e: Error) => toast(e.message, "bad"));
                    }}
                  />
                </dd>
              </>
            )}
            {seat.service && (
              <>
                <dt>Service</dt>
                <dd>{seat.service}</dd>
              </>
            )}
            <dt>Assigned</dt>
            <dd>{assigned}</dd>
            {(seat.askerName || seat.leadName) && (
              <>
                <dt>Working</dt>
                <dd>
                  {seat.leadName ? `called in by ${seat.leadName}` : ""}
                  {seat.leadName && seat.askerName ? " · " : ""}
                  {seat.askerName ? `for ${seat.askerName}` : ""}
                </dd>
              </>
            )}
            {seat.character && (
              <>
                <dt>Appears as</dt>
                <dd>
                  {shared ? seat.character.name : <select className="agent-info-pick" aria-label={`The character ${wearName} wears`} disabled={viewer} value={roster.avatars[wearName] ?? ""} onChange={(e) => void chooseAvatar(wearName, e.target.value || null).catch((err: Error) => toast(err.message, "bad"))}>
                    <option value="">{roster.avatars[wearName] ? "Chosen by its name" : `${seat.character.name} (by its name)`}</option>
                    {ready.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.set}
                      </option>
                    ))}
                  </select>}
                </dd>
              </>
            )}
          </dl>
          <div className="council-acts">
            {seat.status === "working" && seat.crewId && (
              <button type="button" className={`f-pill${following === seat.crewId ? " is-primary" : ""}`} onClick={() => followCrew(following === seat.crewId ? null : seat.crewId!)}>
                {following === seat.crewId ? "Following" : "Follow"}
              </button>
            )}
            {seat.status === "working" && seat.mine && seat.crewId && (
              <button
                type="button"
                className="f-pill"
                onClick={() => {
                  const ask = crewAsk(seat.crewId!);
                  if (ask) stopSession(ask.session);
                }}
              >
                Stop
              </button>
            )}
            {!locked && seat.place && seat.agentKey && (
              <button type="button" className="f-pill agent-info-off" onClick={() => {
                if (shared && !window.confirm(`Take ${seat.name} off this council for everyone on the grid?`)) return;
                void unpostAgent(seat.place!, seat.seatId ?? seat.agentKey!).catch((e: Error) => toast(e.message, "bad"));
              }}>
                Take off this council
              </button>
            )}
          </div>
        </section>

        {seat.status === "working" && (seat.plan || seat.thought) && <RunCard run={{ status: "working", doing: seat.doing, plan: seat.plan, thought: seat.thought, started: seat.started, hue: seat.hue }} variant="full" />}

        {/* what it did to this grid, and what others asked it here: its history, beside the conversation */}
        {(did.length > 0 || others.length > 0) && (
          <details className="agent-history">
            <summary>
              <TimeGlyph size={14} /> History on this grid <i>{did.length + others.length}</i>
            </summary>
            {did.length > 0 && (
              <section className="agent-info-did">
                {did.map((e, i) => (
                  <p key={`${e.at}${i}`}>
                    <span>{e.text}</span>
                    <time>{ago(e.at)}</time>
                  </p>
                ))}
              </section>
            )}
            {others.length > 0 && (
              <section className="agent-info-talk" data-agent-talk>
                {others.map((l) => {
                  const r = l.replies.find((x) => x.name === seat.name)!;
                  return (
                    <div key={l.id} className="agent-info-talk-line">
                      <p className="agent-info-talk-said">
                        <span>
                          {l.by}: {l.text}
                        </span>
                        <time>{ago(l.at)}</time>
                      </p>
                      <p className={`agent-info-talk-back${r.withheld ? " is-withheld" : r.state !== "answered" ? " is-state" : ""}`}>
                        {r.state === "answered" ? (r.text ?? r.withheld) : r.state === "working" ? "working on it" : r.state === "waiting" ? "takes it up next" : r.state === "elsewhere" ? "answered in its own thread" : "finished without a word back"}
                      </p>
                    </div>
                  );
                })}
              </section>
            )}
          </details>
        )}

        {viewer || shared ? seat.task && <p className="council-task">“{seat.task}”</p> : <Conversation seat={seat} />}
      </div>
      {!viewer && !shared && <Composer seat={seat} sec={sec} />}
    </div>
  );
}
