import { GRID_PLACE } from "@foundation/protocol";
import type { CouncilScope } from "../lib/councilOpen";

type Sections = Readonly<Record<string, { name: string }>>;

/** The shared Grid's Council is also its member directory. The full server sends messages
 * to its own Council, so its Grid still shows only the Grid seats. Sections always stay local. */
export function councilPlaces(scope: CouncilScope, sharedSections?: Sections) {
  if (scope.kind === "section") return [scope.id];
  return sharedSections ? [GRID_PLACE, ...Object.keys(sharedSections)] : [GRID_PLACE];
}

export function councilHome(place: string, sections: Sections) {
  return place === GRID_PLACE ? "Whole grid" : sections[place]?.name.trim() || "Untitled section";
}
