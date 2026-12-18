import { useSyncExternalStore } from "react";
import type { MeetingSeat } from "@foundation/protocol";
import { useAvailable } from "../lib/agentsAvailable";
import { useCapabilities } from "../lib/capabilities";
import { usePosted } from "../lib/posted";
import { getState, subscribe } from "../state/store";
import { meetingCouncil } from "./meetingCouncil";

const sectionsOf = () => getState().allSections;

/** Lobby and in-call picker see the same named seats. A full host runs provider tools,
 * while the shared server runs only the inviter's local model in this meeting's section. */
export function useMeetingCouncil(section: string | undefined, present: MeetingSeat[]) {
  const posted = usePosted();
  const available = useAvailable();
  const sections = useSyncExternalStore(subscribe, sectionsOf);
  const caps = useCapabilities();
  const shared = caps.grids === "sync";
  if (!section || (shared && !caps.gridHuddleCouncil)) return [];
  return meetingCouncil(section, posted, available, present, shared
    ? { sections: caps.gridHuddleCouncilSections ? sections : undefined } : undefined);
}
