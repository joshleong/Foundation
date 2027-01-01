/**
 * Who and what, on the timeline (2026-12-12, Josh: "smaller version of the assets that are created in the timeline or
 * icons and diagrams indicating that, people who show up and collaborate"): a person's or an agent's face, the small
 * drawing of a card that was made (its picture when it is still on the grid), and the transport's icons.
 *
 * A face is the shared one (components/Face.tsx): a person's photo or initials on their colour, an agent's figure
 * on its violet line (a ✦ tile under 20 px). An older event names a person the faces list doesn't know: the event's
 * own colour, which is the server's to say, stands in for theirs.
 */

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { TimelineActor, TimelineEvent, TimelineLane } from "@foundation/protocol";
import { AgentFigure } from "../chat/AgentFigure";
import { seats, useRoster } from "../characters/roster";
import { AgentGlyph, ChangesGlyph, MicGlyph, PersonGlyph, TerminalGlyph } from "../shell/glyphs";
import { Face } from "../components/Face";
import { useFace } from "../lib/faces";
import { useFileSrc } from "../lib/fileSrc";
import { initials } from "../shell/Presence";
import { getState } from "../state/store";
import type { MadeGlyph } from "./logic";

export const TimelineSamples = createContext<{ agent: string; picture: string; words?: Record<string, string>; cells?: string[][] } | null>(null);
const Crew = createContext<ReturnType<typeof seats>>({});

/** Assign portraits once for the whole range. Filtering the view must not change who wears one. */
export function TimelineCrew({ events, children }: { events?: TimelineEvent[]; children: ReactNode }) {
  const roster = useRoster();
  const crew = useMemo(() => {
    const names = new Set<string>();
    for (const e of events ?? []) if (e.actor.kind === "agent") names.add(e.actor.name);
    return seats(roster, [...names]);
  }, [roster, events]);
  return <Crew.Provider value={crew}>{children}</Crew.Provider>;
}

export function LaneIcon({ lane }: { lane: TimelineLane }) {
  switch (lane) {
    case "people": return <PersonGlyph size={15} />;
    case "agents": return <AgentGlyph size={15} />;
    case "behind": return <TerminalGlyph size={15} />;
    case "changes": return <ChangesGlyph size={15} />;
    case "chat": return <MadeDrawing glyph="chat" size={15} />;
    case "notes": return <MicGlyph size={15} />;
  }
}

export function TlFace({ actor, size = 24 }: { actor: TimelineActor; size?: number }) {
  const sample = useContext(TimelineSamples);
  const crew = useContext(Crew);
  const person = actor.kind === "person";
  const f = useFace(person ? actor.id : null, person ? actor.name : null);
  if (actor.kind === "agent") {
    return <AgentFigure name={actor.name} character={crew[actor.name]} size={size} className="face is-agent" still={sample ? { src: sample.agent } : undefined} />;
  }
  if (person && !f && actor.color)
    return (
      <span className="face is-person" style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.42)), background: actor.color }} role="img" aria-label={actor.name}>
        {(size < 18 ? initials(actor.name).slice(0, 1) : initials(actor.name)) || "?"}
      </span>
    );
  return <Face who={{ kind: actor.kind, name: actor.name, id: actor.id }} size={size} tip={false} />;
}

/** several people together, their faces overlapping; past five, how many more */
export function TimelineFaces({ names, known, size = 24 }: { names: string[]; known?: TimelineActor; size?: number }) {
  const shown = names.slice(0, names.length > 5 ? 4 : 5);
  return (
    <span className="tl-faces" aria-label={names.join(", ")} role="img">
      {shown.map((name) => <TlFace key={name} actor={known?.name === name ? known : { kind: "person", name }} size={size} />)}
      {names.length > shown.length && <span className="tl-faces-more" style={{ width: size, height: size }}>+{names.length - shown.length}</span>}
    </span>
  );
}

/** a card that was made: its picture when it is a picture still on the grid, else the drawing for its kind */
export function MadeChip({ e, glyph, size = 18 }: { e: TimelineEvent; glyph: MadeGlyph; size?: number }) {
  const sample = useContext(TimelineSamples);
  const card = e.object && !sample ? getState().media[e.object] : undefined;
  const pic = glyph === "picture" && !e.withheld && card?.media === "image" ? card.src : null;
  const file = useFileSrc(pic, !!pic, { width: Math.max(64, size * 3) });
  const [broken, setBroken] = useState<string>();
  const src = glyph === "picture" && sample ? sample.picture : file;
  const show = src && src !== broken;
  return (
    <span className={`tl-made${e.actor.kind === "agent" ? " is-agent" : ""}${show ? " has-pic" : ""}`} style={{ width: size, height: size }} data-tl-made-glyph={glyph}>
      {show ? <img src={src} alt="" draggable={false} decoding="async" onError={() => setBroken(src)} /> : <MadeDrawing glyph={glyph} size={Math.round(size * 0.68)} />}
    </span>
  );
}

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** the small drawing for each kind of card, on a 12-unit square */
export function MadeDrawing({ glyph, size = 12 }: { glyph: MadeGlyph; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden {...S}>
      {DRAW[glyph] ?? DRAW.card}
    </svg>
  );
}

const DRAW: Record<MadeGlyph, React.ReactNode> = {
  note: <path d="M2.5 3h7M2.5 6h7M2.5 9h4.5" />,
  table: (
    <>
      <rect x="1.6" y="2.2" width="8.8" height="7.6" rx="1" />
      <path d="M1.6 5h8.8M1.6 7.4h8.8M5 2.2v7.6" />
    </>
  ),
  picture: (
    <>
      <rect x="1.6" y="2.2" width="8.8" height="7.6" rx="1.2" />
      <circle cx="4.3" cy="4.8" r="0.8" />
      <path d="M2 9l2.6-2.4 1.8 1.6 1.5-1.3L10 8.8" />
    </>
  ),
  video: (
    <>
      <rect x="1.6" y="2.6" width="8.8" height="6.8" rx="1.2" />
      <path d="M5 4.6v2.8L7.4 6Z" />
    </>
  ),
  sound: <path d="M2 6v0M4 4.2v3.6M6 2.6v6.8M8 4.2v3.6M10 5.2v1.6" />,
  map: (
    <>
      <path d="M1.6 3.2l2.8-1 3.2 1.2 2.8-1v6.6l-2.8 1-3.2-1.2-2.8 1Z" />
      <path d="M4.4 2.2v6.6M7.6 3.4V10" />
    </>
  ),
  chat: <path d="M2 3.4c0-.7.5-1.2 1.2-1.2h5.6c.7 0 1.2.5 1.2 1.2v3.4c0 .7-.5 1.2-1.2 1.2H5.4L3 9.8V8H3.2C2.5 8 2 7.5 2 6.8Z" />,
  cad: (
    <>
      <path d="M6 1.6l4 2.2v4.4L6 10.4 2 8.2V3.8Z" />
      <path d="M2 3.8l4 2.2 4-2.2M6 6v4.4" />
    </>
  ),
  doc: (
    <>
      <path d="M3 1.6h4l2 2v6.8H3Z" />
      <path d="M4.4 6h3.2M4.4 8h3.2" />
    </>
  ),
  file: <path d="M3 1.6h4l2 2v6.8H3ZM7 1.6v2h2" />,
  link: (
    <>
      <circle cx="6" cy="6" r="4.2" />
      <path d="M1.8 6h8.4M6 1.8c1.4 1.3 1.4 7.1 0 8.4M6 1.8c-1.4 1.3-1.4 7.1 0 8.4" />
    </>
  ),
  app: (
    <>
      <rect x="1.8" y="1.8" width="8.4" height="8.4" rx="2" />
      <path d="M4.4 4.4h0M7.6 4.4h0M4.4 7.6h0M7.6 7.6h0" strokeWidth="1.8" />
    </>
  ),
  machine: (
    <>
      <rect x="1.6" y="2" width="8.8" height="6" rx="1" />
      <path d="M4.4 10h3.2M6 8v2M3.6 4.6l1.2 1-1.2 1" />
    </>
  ),
  agent: <path d="M6 1.6c.3 2.2 1.2 3.1 3.6 4.4C7.2 7.3 6.3 8.2 6 10.4 5.7 8.2 4.8 7.3 2.4 6 4.8 4.7 5.7 3.8 6 1.6Z" />,
  grid: (
    <>
      <rect x="1.8" y="1.8" width="3.4" height="3.4" rx="0.6" />
      <rect x="6.8" y="1.8" width="3.4" height="3.4" rx="0.6" />
      <rect x="1.8" y="6.8" width="3.4" height="3.4" rx="0.6" />
      <rect x="6.8" y="6.8" width="3.4" height="3.4" rx="0.6" />
    </>
  ),
  card: <rect x="2" y="2.4" width="8" height="7.2" rx="1.2" />,
};

// ---------- the transport's icons: one stroke weight, a 14-unit square ----------

const T = { fill: "currentColor", "aria-hidden": true } as const;

export const PlayIcon = () => (
  <svg width="12" height="12" viewBox="0 0 14 14" {...T}>
    <path d="M4 2.4c0-.6.6-.9 1.1-.6l7 4.6c.5.3.5.9 0 1.2l-7 4.6c-.5.3-1.1 0-1.1-.6Z" />
  </svg>
);
export const PauseIcon = () => (
  <svg width="12" height="12" viewBox="0 0 14 14" {...T}>
    <rect x="3" y="2.2" width="2.8" height="9.6" rx="0.8" />
    <rect x="8.2" y="2.2" width="2.8" height="9.6" rx="0.8" />
  </svg>
);
/** to the event before: a bar and a triangle pointing back */
export const PrevIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" {...T}>
    <rect x="2.6" y="3" width="1.6" height="8" rx="0.6" />
    <path d="M11 3.6c0-.5-.5-.8-.9-.5L5.4 6.5c-.4.3-.4.8 0 1l4.7 3.4c.4.3.9 0 .9-.5Z" />
  </svg>
);
export const NextIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" {...T}>
    <rect x="9.8" y="3" width="1.6" height="8" rx="0.6" />
    <path d="M3 3.6c0-.5.5-.8.9-.5l4.7 3.4c.4.3.4.8 0 1L3.9 10.9c-.4.3-.9 0-.9-.5Z" />
  </svg>
);
/** from the start again: a ring that comes round, with its arrowhead */
export const ReplayIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.2 5.2A4.3 4.3 0 1 1 2.8 8.4" />
    <path d="M2.6 2.6v2.8h2.8" />
  </svg>
);
