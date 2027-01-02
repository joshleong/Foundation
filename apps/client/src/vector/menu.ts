/** The drawing editor's right-click menu: what can be done to the picked shapes, or to the sheet. The app's one menu draws it (components/ContextMenu.tsx). */
import type { VectorNode } from "@foundation/protocol";
import type { MenuItem } from "../components/ContextMenu";
import type { MenuMark } from "../components/menuGlyphs";
import { keys } from "../lib/keys";
import { toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { makeDrawing, shapeId } from "./drawings";
import { reorder, type Change } from "./edit";
import { handedOf, putIn, takeApart } from "./made";
import type { Editor } from "./PluginPanel";
import { arrangeActions, pathActions, type ShapeAction } from "./tools";

interface Ways {
  editor: Editor;
  run(c: Change): boolean;
  copy(cut: boolean): void;
  paste(): void;
  dials(group: string): void;
  group(): void;
  ungroup(): void;
  duplicate(): void;
  remove(): void;
  undo(): void;
  redo(): void;
  /** the brush taken up on a picture or a layer of paint */
  paint(n: VectorNode): void;
}
const COMBINE: Record<string, { mark: MenuMark; short: string }> = {
  unite: { mark: "unite", short: "Unite" },
  minus: { mark: "minusFront", short: "Minus" },
  intersect: { mark: "intersect", short: "Common" },
  exclude: { mark: "exclude", short: "Exclude" },
};

export function editorMenu({ editor: ed, run, copy, paste, dials, group, ungroup, duplicate, remove, undo, redo, paint }: Ways): MenuItem[] {
  const { nodes, picked, viewer } = ed;
  const all = [...nodes];
  const ids = [...picked];
  const some = ids.length > 0;
  const board = activeBoard();
  const one = ids.length === 1 ? nodes.find((n) => n.id === ids[0]) : undefined;
  const act = (a: ShapeAction) => async () => {
    try {
      const got = await a.run(all, ids);
      if (got && run(got)) ed.pick(got.ids);
      if (got?.said) toast(got.said, "ok");
    } catch (e) {
      toast((e as Error).message, "warn");
    }
  };
  const items: MenuItem[] = [];
  if (!viewer)
    items.push(
      { row: "edit", icon: "↶", label: `Undo  ${keys("mod+Z")}`, disabled: !board?.canUndo, action: undo },
      { row: "edit", icon: "↷", label: `Redo  ${keys("mod+shift+Z")}`, disabled: !board?.canRedo, action: redo },
      { row: "edit", icon: "⧉", label: `Copy  ${keys("mod+C")}`, gap: true, disabled: !some, action: () => copy(false) },
      { row: "edit", icon: "✂", label: `Cut  ${keys("mod+X")}`, disabled: !some, action: () => copy(true) },
      { row: "edit", icon: "⿻", label: `Duplicate  ${keys("mod+D")}`, disabled: !some, action: duplicate },
      { row: "edit", icon: "⎘", label: `Paste  ${keys("mod+V")}`, action: paste },
    );
  else if (some) items.push({ icon: "⧉", label: `Copy  ${keys("mod+C")}`, action: () => copy(false) });
  if (viewer || !some) return items;

  if (one?.made)
    items.push(
      { divider: true },
      { mark: "plugin", icon: "⚙", label: "Turn its dials", action: () => dials(one.id) },
      { mark: "spread", icon: "⊞", label: "Take apart", hint: "Plain shapes from here on: the dials go", action: () => void run(takeApart(all, one.id)) },
    );
  if (one && (one.type === "image" || one.type === "paint") && !one.locked) items.push({ divider: true }, { mark: "brush", icon: "✎", label: "Paint on it", hint: one.type === "image" ? "It becomes a layer of paint, as it looks" : undefined, action: () => paint(one) });
  const order = (to: Parameters<typeof reorder>[2]) => () => void run({ put: reorder(all, ids, to) });
  items.push(
    { divider: true },
    { row: "order", mark: "toFront", icon: "⤒", label: "Bring to front  ⇧]", short: "Front", action: order("front") },
    { row: "order", mark: "forward", icon: "↑", label: "Bring forward  ]", short: "Forward", action: order("forward") },
    { row: "order", mark: "backward", icon: "↓", label: "Send backward  [", short: "Back", action: order("backward") },
    { row: "order", mark: "toBack", icon: "⤓", label: "Send to back  ⇧[", short: "To back", action: order("back") },
  );
  const pair = pathActions.filter((a) => COMBINE[a.id]);
  if (pair.some((a) => a.enabled(all, ids))) items.push({ divider: true }, ...pair.map((a): MenuItem => ({ row: "combine", icon: "", label: a.name, disabled: !a.enabled(all, ids), ...COMBINE[a.id]!, action: () => void act(a)() })));
  const rest = [...pathActions.filter((a) => !COMBINE[a.id] && a.id !== "divide"), ...arrangeActions].filter((a) => a.enabled(all, ids));
  if (rest.length) items.push({ divider: true }, ...rest.map((a): MenuItem => ({ tiles: "shape", icon: MARK[a.id] ?? "◌", label: a.name, action: () => void act(a)() })));
  items.push({ divider: true });
  if (ids.length > 1) items.push({ icon: "❖", label: `Group  ${keys("mod+G")}`, action: group });
  if (!one?.made && nodes.some((n) => ids.includes(n.id) && (n.type === "group" || n.type === "frame"))) items.push({ mark: "spread", icon: "⊞", label: `Ungroup  ${keys("mod+shift+G")}`, action: ungroup });
  items.push(
    { mark: "offPile", icon: "⇱", label: "Pull out onto the grid", hint: "A copy as a drawing of its own, beside this one, with its dials", action: () => {
      const h = handedOf(nodes, ids);
      if (!h) return;
      const made = makeDrawing(ed.card.sectionId, one?.name ?? `${ed.card.name}, a part`, { w: h.w, h: h.h, ...(ed.art.mm ? { mm: true } : {}) }, putIn([], h, [0, 0], shapeId).put, { focus: false });
      toast(`${made.name} is on the grid, beside this drawing`, "ok");
    } },
    { divider: true },
    { icon: "🗑", label: `Remove  ${keys("Del")}`, danger: true, action: remove },
  );
  return items;
}
/** the characters menuGlyphs.tsx has a drawing for */
const MARK: Record<string, string> = { offset: "⛶", "outline-line": "✎", simplify: "⌁", words: "T", "reflect-across": "↔", "reflect-down": "⇕", "spread-across": "⇔", "spread-down": "≡", "rotate-copies": "↺" };
