import manifest from "../../../server/starter/characters/manifest.json";
import type { RosterCharacter } from "./roster";

// Only built-in stills. Nothing read from a grid can name a file or URL.
const portraits = import.meta.glob<string>("../../../server/starter/characters/*-portrait.jpg", { import: "default", eager: true, query: "?url" });

export const starters: RosterCharacter[] = manifest.characters.flatMap(({ form, name, set, files, height, identity }) => {
  if (form !== "mesh" || !files.portrait) return [];
  const portrait = portraits[`../../../server/starter/characters/${files.portrait.file}`];
  if (!portrait) return [];
  return [{
    id: `mesh:${set}:${name.toLowerCase()}`, name, set, form, height, identity, refs: [], ready: true,
    stages: {}, files: { portrait }, boardId: "", panelId: "",
  }];
});
