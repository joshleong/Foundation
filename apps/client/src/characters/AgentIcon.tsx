/**
 * An agent's small picture (2026-12-10, Josh: "terns icon is a missing image, lets give tern and agents a small image
 * icon in addition to their avatar"). The council draws an agent alive; everywhere an agent is named in a line (the
 * council's tag over its head, "made by" on a card) it wears this: a round picture of the character it wears, as its
 * card's maker pill always tried to show.
 *
 * Which picture: the character assigned to this very name; else, for one of the server's own crew, the one assigned
 * to Claude (roster.avatars). Its 2D still (portrait, thumb or front). No character, a still not drawn yet, or a
 * picture that doesn't load (a file missing from this server's archive): the agent's initial on the agents' violet,
 * never a broken image.
 */

import { useState } from "react";
import { useFileSrc } from "../lib/fileSrc";
import { stillRole } from "./Avatar";
import { characterFilePath, readyCharacters, useRoster, type RosterCharacter } from "./roster";

/** the character an agent's name wears, if any */
export function useWorn(name: string) {
  const roster = useRoster();
  const id = roster.avatars[name] ?? roster.avatars[name.replace(/\s+\d+$/, "")] ?? roster.avatars.Claude;
  return id ? readyCharacters(roster).find((c) => c.id === id) : undefined;
}

export interface AgentIconProps {
  name: string;
  size?: number;
  className?: string;
  /** the character it wears, where that is already known (its council seat's; null: none). Absent: found by its name */
  character?: RosterCharacter | null;
  /** what stands in for a picture there isn't; absent, its initial */
  mark?: string;
  /** ask the server for a still this wide, not the whole picture */
  width?: number;
}

export function AgentIcon({ name, size = 18, className = "", character, mark, width }: AgentIconProps) {
  const named = useWorn(name);
  const worn = character === undefined ? named : (character ?? undefined);
  const role = worn ? stillRole(worn, "bust") : null;
  const path = worn && role ? characterFilePath(worn.id, role, worn.files[role as keyof typeof worn.files]) : null;
  const src = useFileSrc(path, true, width ? { width } : undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const showPicture = Boolean(src) && failed !== src;
  const initial = mark ?? (name.trim()[0] ?? "✦").toUpperCase();
  return (
    <span className={`agent-icon${showPicture ? " has-picture" : ""} ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }} aria-hidden data-agent-icon={name} data-worn={worn?.id} data-still={showPicture ? (role ?? undefined) : undefined}>
      {showPicture ? <img src={src} alt="" draggable={false} onError={() => setFailed(src ?? null)} /> : initial}
    </span>
  );
}
