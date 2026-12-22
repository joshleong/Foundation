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
import { characterFilePath, readyCharacters, useRoster } from "./roster";

/** the character an agent's name wears, if any */
export function useWorn(name: string) {
  const roster = useRoster();
  const id = roster.avatars[name] ?? roster.avatars[name.replace(/\s+\d+$/, "")] ?? roster.avatars.Claude;
  return id ? readyCharacters(roster).find((c) => c.id === id) : undefined;
}

export function AgentIcon({ name, size = 18, className = "" }: { name: string; size?: number; className?: string }) {
  const worn = useWorn(name);
  const role = worn ? stillRole(worn, "bust") : null;
  const path = worn && role ? characterFilePath(worn.id, role, worn.files[role as keyof typeof worn.files]) : null;
  const src = useFileSrc(path);
  const [failed, setFailed] = useState<string | null>(null);
  const showPicture = Boolean(src) && failed !== src;
  const initial = (name.trim()[0] ?? "✦").toUpperCase();
  return (
    <span className={`agent-icon${showPicture ? " has-picture" : ""} ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }} aria-hidden data-agent-icon={name}>
      {showPicture ? <img src={src} alt="" draggable={false} onError={() => setFailed(src ?? null)} /> : initial}
    </span>
  );
}
