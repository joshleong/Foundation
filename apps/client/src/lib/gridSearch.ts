import type { SearchHit } from "@foundation/protocol";
import type { BoardRow } from "./grids";

// A title copied out of a document may contain a middle dot or a different
// dash. Keep the original spelling for display and normalize only for search.
const words = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

export function matchGridTitles(grids: BoardRow[], query: string): BoardRow[] {
  const term = words(query);
  if (!term) return [];
  const tokens = term.split(" ");
  const matches = grids.flatMap(grid => {
    const name = words(grid.name);
    const rank = name === term ? 0 : name.startsWith(term) ? 1 : name.includes(term) ? 2 :
      tokens.every(token => name.includes(token)) ? 3 : -1;
    return rank < 0 ? [] : [{ grid, rank }];
  });
  return matches.sort((a, b) => a.rank - b.rank || a.grid.name.localeCompare(b.grid.name))
    .slice(0, 6).map(match => match.grid);
}

// A card in a Grid can have the very same title. Only collapse a Grid's
// own result, never a file or a card with an object target.
export function isGridResult(hit: SearchHit, grids: BoardRow[]): boolean {
  return hit.source === "board" && !hit.objectId && grids.some(g => hit.id === g.id || hit.id === "board:" + g.id);
}
