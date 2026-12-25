/**
 * Presence: who's on the board (avatar stack in the bar) and where they are
 * (cursors in world space, counter-scaled so they read the same at any zoom).
 * Agents appear the same way, in the agent violet, ringing what they touch.
 */

import { openCouncil } from "../lib/councilOpen";
import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { activeBoard, onBoardChange, type PeerState } from "../sync/board";
import { onCamera, onPointer } from "../state/camera";
import { useFace } from "../lib/faces";
import { useFileSrc } from "../lib/fileSrc";
import { AgentIcon } from "../characters/AgentIcon";
import { CREW_FACES, CrewFace, useCrewFaces } from "./CrewFace";

export function useActiveBoard() {
  return useSyncExternalStore(onBoardChange, activeBoard);
}

/** re-render on awareness/status changes of the active board */
export function useBoardTick() {
  const board = useActiveBoard();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!board) return;
    return board.subscribe(() => setTick((t) => t + 1));
  }, [board]);
  return board;
}

export function usePeers(): PeerState[] {
  const board = useBoardTick();
  return board?.peers() ?? [];
}

/** a person's photo, found by the name the server gave them (lib/faces.ts), never by anything the peer says of itself */
function usePhoto(name: string | null) {
  const face = useFace(null, name);
  return useFileSrc(face?.photo ?? null, Boolean(face?.photo), { width: 96 });
}

/** who a cursor is, before its name: a person's photo (nothing when they have none), an agent's picture or its ✦ */
export const PeerFace = memo(function PeerFace({ name, agent, size }: { name: string; agent: boolean; size: number }) {
  const photo = usePhoto(agent ? null : name);
  if (agent) return <AgentIcon name={name} size={size} width={size * 3} mark="✦" className="crew-face" />;
  return photo ? <img className="peer-photo" src={photo} alt="" draggable={false} style={{ width: size, height: size }} /> : null;
});

export function PeerCursors() {
  const board = useBoardTick();
  const layer = useRef<HTMLDivElement>(null);

  // publish my pointer (world coords) to awareness
  useEffect(() => {
    if (!board) return;
    return onPointer((p) => board.setCursor(p));
  }, [board]);

  // counter-scale cursors so they stay screen-sized
  useEffect(
    () =>
      onCamera((c) => {
        layer.current?.style.setProperty("--inv-scale", String(1 / c.scale));
      }),
    [],
  );

  // the crew draws its own cursors (Crew.tsx)
  const peers = board?.peers().filter((p) => p.cursor && !p.crew) ?? [];
  return (
    <div ref={layer} className="peer-cursors" aria-hidden>
      {peers.map((p) => (
        <div
          key={p.clientId}
          className={`peer-cursor${p.user.agent ? " is-agent" : ""}`}
          style={{ transform: `translate3d(${p.cursor!.x}px, ${p.cursor!.y}px, 0) scale(var(--inv-scale, 1))`, ["--peer" as string]: p.user.color }}
        >
          <svg width="18" height="20" viewBox="0 0 18 20">
            <path d="M1.5 1.5 L16 9.5 L9.2 11.2 L6 18 Z" fill="var(--peer)" stroke="var(--color-raise)" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span className="peer-name">
            {CREW_FACES && <PeerFace name={p.user.name} agent={!!p.user.agent} size={20} />}
            {p.user.name}
          </span>
        </div>
      ))}
    </div>
  );
}

/** everyone else on the board (you're the avatar at the end of the capsule) */
/** someone on the grid now: their photo when they have one (2026-12-12), else their initials on their colour */
function PeerAvatar({ name, color, agent, index }: { name: string; color: string; agent: boolean; index: number }) {
  const src = usePhoto(agent ? null : name);
  return (
    <span className={`presence-avatar${agent ? " is-agent" : ""}${src ? " has-photo" : ""}`} style={{ background: agent || src ? undefined : color, zIndex: `calc(var(--z-stack) - ${index})` }} title={name}>
      {agent ? "✦" : src ? <img src={src} alt="" draggable={false} /> : initials(name)}
    </span>
  );
}

export function PresenceStack() {
  const peers = usePeers();
  const faces = useCrewFaces();
  const people = peers;
  if (people.length === 0) return null;
  const shown = people.slice(0, 5);
  return (
    <div className="presence-stack" title={people.map((p) => p.user.name).join(", ")}>
      {shown.map((p, i) =>
        p.crew ? (
          <button
            key={p.clientId}
            type="button"
            className="presence-avatar is-agent is-interactive"
            style={{ background: `var(--color-crew-${p.crew.hue % 6})`, ["--crew" as string]: `var(--color-crew-${p.crew.hue % 6})`, zIndex: `calc(var(--z-stack) - ${i})` }}
            aria-label={`Open council for ${p.user.name}`}
            data-tip={`${p.user.name} · Open council`}
            onClick={() => openCouncil({ kind: "board" })}
          >
            {CREW_FACES ? <CrewFace name={p.user.name} character={faces.get(p.crew.id)} size={18} /> : "✦"}
          </button>
        ) : (
          <PeerAvatar key={p.clientId} name={p.user.name} color={p.user.color} agent={!!p.user.agent} index={i} />
        ),
      )}
      {people.length > shown.length && <span className="presence-more">+{people.length - shown.length}</span>}
    </div>
  );
}

export function initials(name: string) {
  return name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
