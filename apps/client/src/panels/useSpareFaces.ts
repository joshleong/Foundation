/** The shape an agent stands in before it has a character of its own, or while that is on its way: a bundled one by its
 * name, so the lobby and the call show the same silhouette (MeetingLobby.tsx, MeetingAgents.tsx). */
import { useEffect, useMemo, useState } from "react";
import { meetingSeats, starterCharacters, type RosterCharacter } from "../characters/roster";

export function useSpareFaces(names: string[], needed: boolean) {
  const [bundled, setBundled] = useState<RosterCharacter[]>([]);
  useEffect(() => {
    if (!needed) return;
    let here = true;
    void starterCharacters().then((all) => { if (here) setBundled(all); }, () => {});
    return () => { here = false; };
  }, [needed]);
  const key = names.join("\n");
  return useMemo(() => meetingSeats({ characters: bundled, avatars: {}, loaded: true }, key.split("\n")), [bundled, key]);
}
