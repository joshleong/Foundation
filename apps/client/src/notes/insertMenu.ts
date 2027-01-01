/** the ribbon's Insert: the slash menu's blocks that are put in, not turned into (notes/blocks.ts) */
import { openContextMenu, type MenuItem } from "../components/ContextMenu";
import { NOTE_BLOCKS, type BlockKind } from "./blocks";

const PUT: BlockKind[] = ["table", "callout-note", "callout-tip", "callout-warning", "toggle", "code", "divider", "page", "bookmark"];

export function openInsertMenu(at: HTMLElement, put: (kind: BlockKind) => void) {
  const r = at.getBoundingClientRect();
  const items = PUT.map((id): MenuItem => {
    const b = NOTE_BLOCKS.find((x) => x.id === id)!;
    return { label: b.name, hint: b.hint, action: () => put(id) };
  });
  openContextMenu(r.left, r.bottom + 4, [...items, { divider: true }, { label: "Or type / in the words", disabled: true }]);
}
