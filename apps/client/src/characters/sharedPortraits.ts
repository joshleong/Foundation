import manifest from "../../../server/starter/characters/manifest.json";
import type { RosterCharacter } from "./roster";

// Only build-time asset URLs. A shared Grid can pick a character, never a file.
// Resolving the URLs doesn't download the rigs. Only a meeting opens those.
const portraits = import.meta.glob<string>("../../../server/starter/characters/*-portrait.jpg", { import: "default", eager: true, query: "?url" });
const rigs = import.meta.glob<string>("../../../server/starter/characters/*-mavatar.mavatar", { import: "default", eager: true, query: "?url" });

export const starters: RosterCharacter[] = manifest.characters.flatMap(({ form, name, set, files, height, identity }) => {
  if (form !== "mesh" || !files.portrait) return [];
  const portrait = portraits[`../../../server/starter/characters/${files.portrait.file}`];
  if (!portrait) return [];
  const meetingRig = files.mavatar && rigs[`../../../server/starter/characters/${files.mavatar.file}`];
  return [{
    id: `mesh:${set}:${name.toLowerCase()}`, name, set, form, height, identity, refs: [], ready: true,
    stages: {}, files: { portrait }, meetingRig, boardId: "", panelId: "",
  }];
});
