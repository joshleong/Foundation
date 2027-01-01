/**
 * A card's right-click menu (2026-11-18, Josh: "You should be able to right click on primitives and get some
 * contextual menus, such as removing an item, minimizing it, showing its inputs and outputs in greater
 * detail"). One menu for every kind of card, built from what the card is: a plain list (ContextMenu.tsx).
 *
 *   the card's name
 *   [undo redo | copy cut paste]   one line of icons
 *   its notes · Add a note…
 *   Ping · Share to chat… · Where it was said (a file's card) · Neuron view · Full screen · Minimize / Restore
 *   [Grid | Free float]   where it lies: in the flow, or over the other cards (store.setObjectPlace)
 *   [pin / fill · dock left right]   one line of icons, where it is shown pressed
 *   Inputs and outputs… (anything wired, or with ports: opens them in the right pane)
 *   Open as a tab (an app or a page) · Copy a link to it
 *   Remove
 *
 * A viewer gets the ones that change nothing: frame, full screen, inputs and outputs, copy the link.
 * A table's cells keep their own menu (rows, columns); this one is its header's and every other card's.
 */

import { openNeuron } from "../neuron/open";
import { isHostable, pageInBrowser, TABLE_SHOWN, type NotePoint } from "@foundation/protocol";
import { toggleFullscreen } from "../lib/cardUse";
import { openDetail } from "../lib/detail";
import { openAppTab, openGrid } from "../lib/grids";
import { makeNotePage } from "../notes/noteSync";
import { IS_MAC, keys } from "../lib/keys";
import { canPin, cardPlace, getObject, getState, hostOf, inGrid, isPanel, modeOf, objectsInSection, sideOf, raiseCard, removeObject, requestSnap, sectionById, setObjectFolded, setObjectPinned, setObjectPlace, setObjectSide, setSectionHost, setTableShown, updatePanel, type AnyObject } from "../state/store";
import { getUi, toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { openContextMenu, type MenuItem } from "./ContextMenu";
import { pingAboutCard } from "../chat/ping";
import { shareCard } from "../chat/Share";
import { fileOnCard, filePlacesHere, openSaid } from "../chat/filePlaces";
import { chatCan } from "../chat/serverLogic";
import { getChat } from "../chat/model";
import { placedBy, placedWords } from "../lib/placedBy";
import { noteMenuItems } from "../shell/CardNotes";
import { textFormatItems } from "./textFormat";
import { FLOWFORM } from "../backend/line";

/**
 * Copy, cut and paste of cards, for the menus (lib/cardClipboard.ts fills these in when it binds the keys; it reads
 * this file, so the menus reach it this way round).
 */
/**
 * Where a card lies, in its menus (the card's right-click, its ⋯, a picture's): in a Grid section, in the cells or free
 * over the other cards; and, for a card that lies over others (a Free section's, or one set free), where it is in that
 * stack: to the front, forward, backward, to the back (2026-12-13, Josh: "have an option in the ellispis menu to move
 * it up or down in order"). In a Flow section, Pin left and Pin right instead. None for a viewer, a pinned card or a
 * section's app.
 */
export function placeItems(o: AnyObject): MenuItem[] {
  const sec = sectionById(o.sectionId);
  if (getUi().role === "viewer" || o.pinned || !sec || sec.host === o.id) return [];
  const id = o.id;
  const out: MenuItem[] = [];
  const mode = modeOf(sec);
  const lies = mode === "grid" ? cardPlace(o) : null;
  if (mode === "flow") {
    // pinned to a side of a Flow section, the section's height, while the rest scrolls (store.setObjectSide; only Flow
    // has it: 2026-12-14, Josh: "this mode has the pin to right side or left side function"). The one it is shows
    // pressed, and pressing it again puts the card back in the flow
    const side = sideOf(o, sec);
    out.push(
      { divider: true },
      { row: "lies", mark: "pinLeft" as const, icon: "◧", label: side === "left" ? "Unpin from the left" : "Pin left", short: "Pin left", hint: "At the section's left edge, its height: it stays while the rest scrolls", on: side === "left", action: () => setObjectSide(id, side === "left" ? null : "left") },
      { row: "lies", mark: "pinRight" as const, icon: "◨", label: side === "right" ? "Unpin from the right" : "Pin right", short: "Pin right", hint: "At the section's right edge, its height: it stays while the rest scrolls", on: side === "right", action: () => setObjectSide(id, side === "right" ? null : "right") },
    );
  }
  if (lies)
    out.push(
      { divider: true },
      { row: "lies", mark: "cells" as const, icon: "⌗", label: "Grid", short: "Grid", hint: "In the section's cells: smaller cards move out of its way", on: lies === "grid", action: () => setObjectPlace(id, "grid") },
      { row: "lies", mark: "float" as const, icon: "✥", label: "Free float", short: "Free float", hint: "Over the other cards, where you put it: nothing moves for it", on: lies === "float", action: () => setObjectPlace(id, "float") },
    );
  // where cards lie over each other: a Free section, or a card unlocked in a Grid one (a Flow section's never do)
  if (mode === "free" || (mode === "grid" && !inGrid(o, sec)))
    out.push(
      { divider: true },
      { row: "order", mark: "toFront" as const, icon: "⤒", label: "Bring to front", short: "Front", hint: "In front of every card it lies over", action: () => raiseCard(id, "front") },
      { row: "order", mark: "forward" as const, icon: "↑", label: "Bring forward", short: "Forward", hint: "In front of the next card up", action: () => raiseCard(id, "forward") },
      { row: "order", mark: "backward" as const, icon: "↓", label: "Send backward", short: "Back", hint: "Behind the next card down", action: () => raiseCard(id, "backward") },
      { row: "order", mark: "toBack" as const, icon: "⤓", label: "Send to back", short: "To back", hint: "Behind every card it lies over", action: () => raiseCard(id, "back") },
    );
  return out;
}

export const clipActs: { copy?(id: string, cut: boolean): void; paste?(at?: { x: number; y: number }): void; canPaste?(): boolean; duplicate?(id: string): void } = {};

/** what a card is called in a sentence */
export function kindWord(o: AnyObject): string {
  if (isPanel(o)) return o.panel === "app" ? "app" : o.panel === "link" ? "page" : o.panel === "file" ? "file" : o.panel === "machine" ? "machine" : o.panel === "vector" ? "drawing" : o.panel;
  if ("cols" in o) return "table";
  if ("sourceTableId" in o) return "map";
  if ("text" in o) return o.line ? "text" : "note";
  if (o.note) return o.media === "audio" ? "voice note" : "video note";
  return o.media === "audio" ? "sound" : o.media === "video" ? "video" : "image";
}

/** for what shows a file (a card, or one picture of a pile): the way back to the message in ChatForm that carried it */
export function saidItems(o: object): MenuItem[] {
  const file = filePlacesHere ? fileOnCard(o) : null;
  return file ? [{ icon: "↩", label: "Where it was said", hint: "The message in ChatForm that carried this file", action: () => void openSaid(file) }] : [];
}

/** a word at the head of a label: "note" → "Note" */
export const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** does this card have anything coming in or going out: ports of its own, or a wire to it */
export function hasWiring(o: AnyObject): boolean {
  if (isPanel(o) && (o.ports.length > 0 || o.panel === "chart")) return true; // a chart reads a table
  if ("sourceTableId" in o) return true; // a map reads a table
  const st = getState();
  if ("cols" in o) return Object.values(st.maps).some((m) => m.sourceTableId === o.id) || Object.values(st.panels).some((p) => p.chart?.table === o.id);
  return Object.values(st.links).some((l) => l.from.panel === o.id || l.to.panel === o.id);
}

/** ask the card's own frame to remove it (it asks first when that would lose something); cards without one go at once */
export const CARD_REMOVE = "foundation:card-remove";
/** remove a card the way its frame does (the menu's Remove, the Delete key); true when it's gone now, false when it asks first */
export function removeCard(id: string): boolean {
  const ev = new CustomEvent(CARD_REMOVE, { detail: { id, handled: false } });
  window.dispatchEvent(ev);
  if (!ev.detail.handled) removeObject(id);
  return !getObject(id);
}

/** Attribution comes only from the server's placed map. */
export function attributionItems(id: string): MenuItem[] {
  const put = placedBy(id);
  return put ? [{ label: placedWords(put), disabled: true }] : [];
}

/** Both entry points use the same placement rules. The pill already shows expand or restore. */
function viewItems(o: AnyObject, viewer: boolean, pill: boolean): MenuItem[] {
  const id = o.id;
  const sec = getState().sections[o.sectionId];
  const hosted = hostOf(o.sectionId)?.id === id;
  const items: MenuItem[] = [];
  if (pill) items.push({ icon: "⛶", label: "Frame it", action: () => requestSnap({ kind: "object", id }) });
  items.push({ icon: "⌬", label: "Neuron view", hint: "What flows in and out", action: () => openNeuron({ kind: "card", id }) });
  if (!pill) items.push({ icon: "⤢", label: `Full screen  ${keys("mod+enter")}`, action: () => void toggleFullscreen(id) });
  if (!viewer && !hosted && !o.pinned && !("media" in o) && !(isPanel(o) && o.panel === "vector") && !("line" in o && o.line) && !(pill && o.folded)) {
    if ("cols" in o) items.push(o.folded ? { icon: "▾", label: "Open the table", action: () => setObjectFolded(id, false) } : { icon: "▸", label: "Fold to its bar", action: () => setObjectFolded(id, true) });
    else items.push(o.folded ? { icon: "▢", label: "Restore", action: () => setObjectFolded(id, false) } : { icon: "▁", label: "Minimize", action: () => setObjectFolded(id, true) });
  }

  // a long table stands short, its other rows a press away
  if (!FLOWFORM && !viewer && !pill && "cols" in o && !o.folded && !o.pinned && (o.showRows || o.rows > TABLE_SHOWN))
    items.push(o.showRows ? { icon: "≡", label: "Always show every row", action: () => setTableShown(id, { showRows: null }) } : { icon: "≡", label: `Show the first ${TABLE_SHOWN} rows`, hint: "The rest are one press away, under them", action: () => setTableShown(id, { showRows: TABLE_SHOWN }) });

  // where it sits, as one line of icons that name themselves on roll-over (2026-12-09, Josh: "the docking functionality
  // in the context menu can just be a horizontal list of icons instead of pushing down the whole context menu")
  if (!viewer) {
    const place: MenuItem[] = [];
    const add = (it: Omit<MenuItem, "row">) => place.push({ ...it, row: "place" });
    if (canPin(o)) add(o.pinned ? { mark: "unpin" as const, icon: "◱", label: "Unpin", action: () => setObjectPinned(id, false) } : { mark: "pin" as const, icon: "⊟", label: "Pin to section", action: () => setObjectPinned(id, true) });
    if (isPanel(o) && isHostable(o.panel) && sec) {
      if (hosted) add({ icon: "◱", label: "Show as a card", action: () => setSectionHost(o.sectionId, null) });
      else if (objectsInSection(o.sectionId).length === 1) add({ icon: "◳", label: "Fill the section", action: () => setSectionHost(o.sectionId, id) });
    }
    // where it lies, and where it is among the cards it lies over (placeItems)
    if (!hosted) items.push(...placeItems(o));
    if (place.length) items.push({ divider: true }, ...place);
  }
  return items;
}

function removeItems(id: string, viewer: boolean): MenuItem[] {
  return viewer ? [] : [{ divider: true }, { icon: "🗑", label: `Remove  ${keys(IS_MAC ? "⌫" : "Del")}`, danger: true, action: () => void removeCard(id) }];
}

/** Keep the card's own commands first. Clipboard, notes and sharing remain in the right-click menu. */
export function openCardMore(id: string, button: HTMLElement, extras: MenuItem[] = []) {
  const o = getObject(id);
  if (!o) return;
  const viewer = getUi().role === "viewer";
  const items = attributionItems(id);
  if (extras.length) items.push(...extras, { divider: true });
  items.push(...viewItems(o, viewer, true), ...removeItems(id, viewer));
  const r = button.getBoundingClientRect();
  openContextMenu(r.left, r.bottom, items, {
    kind: cap(kindWord(o)), name: o.name,
    el: button.closest(".frame-card, .table-card, .map-card"),
    onDismiss: () => button.focus({ preventScroll: true }),
  });
}

/** a place on the screen as a place on the card under it (a margin note can point there); null off the card */
function spotOn(id: string, at: { x: number; y: number }): NotePoint | null {
  const r = document.querySelector(`.obj-slot[data-obj-id="${CSS.escape(id)}"] :is(.frame-card, .table-card, .map-card)`)?.getBoundingClientRect();
  if (!r?.width || !r.height || at.x < r.left || at.x > r.right || at.y < r.top || at.y > r.bottom) return null;
  return { x: (at.x - r.left) / r.width, y: (at.y - r.top) / r.height };
}

/** the items for one card; `null` when it's gone */
export function cardMenuItems(id: string, at?: { x: number; y: number }): MenuItem[] | null {
  const o = getObject(id);
  if (!o) return null;
  const viewer = getUi().role === "viewer";
  const word = kindWord(o);
  const items: MenuItem[] = [{ heading: o.name || word }];
  items.push(...attributionItems(id));

  // near the top, one line of icons (2026-12-09, Josh: "cut paste and undo and redo can also be another list of icons
  // near the top"): undo and redo the grid's own steps (sync/board.ts, the keys' lib/gridUndo.ts), then copy, cut and
  // paste, the keys' own (lib/cardClipboard.ts). A viewer copies.
  const board = activeBoard();
  const edit: MenuItem[] = [];
  if (!viewer && board) {
    edit.push({ row: "edit", icon: "↶", label: `Undo  ${keys("mod+Z")}`, disabled: !board.canUndo, action: () => void board.undo() });
    edit.push({ row: "edit", icon: "↷", label: `Redo  ${keys("mod+shift+Z")}`, disabled: !board.canRedo, action: () => void board.redo() });
  }
  if (clipActs.copy) {
    edit.push({ row: "edit", icon: "⧉", label: `Copy  ${keys("mod+C")}`, gap: edit.length > 0, action: () => clipActs.copy?.(id, false) });
    if (!viewer) {
      edit.push({ row: "edit", icon: "✂", label: `Cut  ${keys("mod+X")}`, action: () => clipActs.copy?.(id, true) });
      edit.push({ row: "edit", icon: "⿻", label: `Duplicate  ${keys("mod+D")}`, action: () => clipActs.duplicate?.(id) });
      edit.push({ row: "edit", icon: "⎘", label: `Paste  ${keys("mod+V")}`, disabled: !clipActs.canPaste?.(), action: () => clipActs.paste?.(at) });
    }
  }
  if (edit.length) items.push(...edit, { divider: true });

  // a Text's formatting, as its corner's Format menu has it (textFormat.tsx)
  const text = word === "text" ? getState().notes[id] : undefined;
  if (!viewer && text) items.push(...textFormatItems(text), { divider: true });

  // the notes on this card, and a line to add one (shell/CardNotes.tsx)
  const notes = noteMenuItems(id, viewer, at && spotOn(id, at));
  if (notes.length) items.push(...notes, { divider: true });

  // someone, in ChatForm, about this card (chat/ping.ts): whom I pinged lately, who made it, who's here, who worked here
  items.push({ icon: "@", label: "Ping…", hint: "A person or an agent, in ChatForm, about this", action: () => pingAboutCard(id, at?.x ?? window.innerWidth / 2 - 150, at?.y ?? 120) });
  // pushed to the channels (2026-12-12, Josh: "for it to be shared and pushed to the channels"): a copy of it in one or
  // more conversations at once, with words of my own (chat/Share.tsx). A viewer shares too: it writes chat, not the grid
  const chat = getChat();
  if (chatCan(chat.remote, chat.features, "share")) items.push({ mark: "share" as const, icon: "↗", label: "Share to chat…", hint: "A copy of it in one or more ChatForm conversations", action: () => shareCard(id) });
  items.push(...saidItems(o));
  items.push(...viewItems(o, viewer, false));

  const more: MenuItem[] = [];
  // a note as a page of its own (docs/notes.md): a grid's note becomes one, a card showing one opens it
  if ("text" in o && !("media" in o)) {
    const ref = (o as { ref?: string }).ref;
    if (ref) more.push({ icon: "▤", label: "Open the page", action: () => openGrid(ref) });
    else if (!viewer)
      more.push({
        icon: "▤",
        label: "Make it a page",
        action: () => {
          const board = activeBoard()?.boardId;
          if (!board) return;
          void makeNotePage(board, id).then((r) => (typeof r === "string" ? toast(r, "bad") : toast(`“${o.name}” is a page in Notes now: the card shows it, and an edit in either place shows in both`, "ok")));
        },
      });
  }
  if (hasWiring(o)) more.push({ icon: "⇄", label: "Inputs and outputs…", action: () => openDetail({ kind: "ports", title: `${o.name}: inputs and outputs`, id }) });
  if (isPanel(o) && o.url && (o.panel === "app" || o.panel === "link") && !viewer)
    more.push({
      icon: "◈",
      label: "Open as a tab",
      action: () => void openAppTab({ url: o.url, name: o.name }).then((err) => err && toast(err, "bad")),
    });
  // a site that shows blank in a frame (it refuses framing, or its sign-in doesn't reach a frame) runs in the built-in browser instead
  if (isPanel(o) && o.url && (o.panel === "app" || o.panel === "link") && !o.fromMachine && !viewer)
    more.push(
      pageInBrowser(o)
        ? { icon: "▭", label: "Show it in a frame", action: () => updatePanel(id, { via: "frame" }) }
        : { icon: "◉", label: "Show in the browser", action: () => updatePanel(id, { via: "browser", panel: "app" }) },
    );
  more.push({
    icon: "⌁",
    label: "Copy link",
    action: () => {
      const url = new URL(window.location.href);
      url.hash = "";
      url.search = "";
      url.searchParams.set("board", activeBoard()?.boardId ?? "company");
      url.searchParams.set("focus", id);
      void navigator.clipboard.writeText(url.toString()).then(
        () => toast("Link copied", "ok"),
        () => toast("The browser wouldn't copy it", "warn"),
      );
    },
  });
  items.push({ divider: true }, ...more);

  items.push(...removeItems(id, viewer));
  return items;
}
