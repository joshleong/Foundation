/**
 * Using a card (2026-11-11, Josh: "Don't allow any of the objects to take
 * over scroll, give them a ctrl keyboard command to interact with them, and
 * allow them to be fullscreened").
 *
 * A card on the grid is something you look at and move. The wheel always pans
 * the grid, wherever the pointer is: over a live app, a map, a terminal or a
 * list. ⌘/Ctrl-wheel zooms the grid; over a card with more in it than fits, Ctrl held
 * on the keyboard (or Alt) scrolls through that card (lib/cardScroll.ts).
 * To use what's inside a card:
 *
 *   - ⌘-click (Ctrl-click elsewhere) puts it **in use** in place: the app,
 *     map, list or terminal takes the pointer and the wheel while the pointer
 *     is on it. Esc, a click elsewhere, or panning the grid ends it.
 *   - ⌘↵ / Ctrl+Enter, or ⤢ on the card, opens it **full screen**. Notes
 *     and pictures use their own views. Files can expand in the window if
 *     browser full screen is blocked.
 *
 * Holding the modifier shows which card a click would put in use.
 */

import { getUi, setUi, toast } from "../state/ui";
import { IS_MAC } from "./keys";
import { closeImage, imageOpen, isViewable, openImage } from "../components/ImageView";
import { getState } from "../state/store";
import { activeBoard } from "../sync/board";
import { openGridNote } from "../notes/gridNotes";
import { FLOWFORM } from "../backend/line";
import { grids } from "./grids";

/** the platform's modifier: ⌘ on a Mac (⌃-click is the right button there), Ctrl elsewhere */
export const modHeld = (e: { ctrlKey: boolean; metaKey: boolean }) => (IS_MAC ? e.metaKey : e.ctrlKey);

/** the card (object id) an element sits in */
export function cardOf(el: EventTarget | null): string | null {
  return el instanceof Element ? (el.closest<HTMLElement>("[data-obj-id]")?.dataset.objId ?? null) : null;
}

/** whether an event's target is inside the card that's in use (or full screen) */
export function inUse(target: EventTarget | null): boolean {
  const id = getUi().engaged;
  return !!id && cardOf(target) === id;
}

export function putInUse(id: string) {
  if (getUi().engaged !== id) setUi({ engaged: id });
}

export function releaseCard() {
  if (getUi().engaged && !fullscreenCard()) setUi({ engaged: null });
}

// ---------- full screen ----------

/** the element a card goes full screen with: its frame (the whole card), or the app filling a section */
function fullscreenTarget(id: string): HTMLElement | null {
  const slot = document.querySelector<HTMLElement>(`[data-obj-id="${CSS.escape(id)}"]`);
  if (!slot) return null;
  return slot.matches(".fs-able") ? slot : slot.querySelector<HTMLElement>(".fs-able");
}

// In embedded browsers a file or a city can still use the window. The top layer escapes the
// grid's transforms and clipping without remounting the viewer or its canvas.
const FILE_EXPANSION = "foundation:file-expansion";
let expandedFile: HTMLElement | null = null;

function expandFile(el: HTMLElement): boolean {
  if (!el.matches(".frame-card:is(.kind-file, .kind-city)") || !el.isConnected || !el.showPopover || document.fullscreenElement || expandedFile) return false;
  el.popover = "manual";
  try {
    el.showPopover();
  } catch {
    el.removeAttribute("popover");
    return false;
  }
  expandedFile = el;
  document.dispatchEvent(new Event(FILE_EXPANSION));
  return true;
}

export function closeExpandedFile(el: HTMLElement) {
  if (el !== expandedFile) return;
  expandedFile = null;
  if (el.matches(":popover-open")) el.hidePopover();
  el.removeAttribute("popover");
  document.dispatchEvent(new Event(FILE_EXPANSION));
  requestAnimationFrame(() => {
    if (el.isConnected && !fullscreenCard()) el.querySelector<HTMLButtonElement>(".fs-open")?.focus({ preventScroll: true });
  });
}

/** the card that's full screen now, if one is */
export function fullscreenCard(): string | null {
  return cardOf(document.fullscreenElement ?? expandedFile);
}

/** what is asked of the browser, or a no when it says nothing: some embedded ones never do (seen 2026-12-30) */
const ANSWER_MS = 1200;
const answered = (asked: Promise<void>) => Promise.race([asked, new Promise<never>((_, no) => window.setTimeout(() => no(new Error("no answer")), ANSWER_MS))]);

export async function toggleFullscreen(id: string) {
  // a picture or a video zooms in out of its card instead, and fills the window (components/ImageView.tsx)
  if (isViewable(id)) {
    if (imageOpen()) closeImage();
    else openImage(id);
    return;
  }
  if (fullscreenCard() === id) {
    if (expandedFile && !document.fullscreenElement) return closeExpandedFile(expandedFile);
    await document.exitFullscreen().catch(() => {});
    return;
  }
  const note = getState().notes[id];
  if (note && !note.line && !FLOWFORM && !getUi().presenting) {
    const board = activeBoard()?.boardId;
    if (board && (!note.ref || grids().some((g) => g.id === note.ref && g.kind === "note"))) return openGridNote(board, note);
  }
  const el = fullscreenTarget(id);
  if (el?.requestFullscreen && document.fullscreenEnabled !== false) {
    try {
      await answered(el.requestFullscreen({ navigationUI: "hide" }));
      return;
    } catch { /* embedded browsers can deny browser full screen, or never answer */ }
  }
  if (el && expandFile(el)) return;
  toast("This window won't let a card go full screen. Open Foundation in its own window or a browser tab to use it", "warn");
}

let installed = false;
let pointer: { x: number; y: number } | null = null;
let keyDown = false;

/**
 * Once per page: the modifier hint, ⌘↵ / Ctrl+Enter, and keeping "in use" in
 * step with full screen. Returns nothing to undo: it lives as long as the page.
 */
export function installCardUse() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const root = document.documentElement;
  const held = (on: boolean) => {
    keyDown = on;
    root.classList.toggle("use-key-held", on);
  };
  window.addEventListener(
    "pointermove",
    (e) => {
      pointer = { x: e.clientX, y: e.clientY };
      // the key went down or came up while the window wasn't listening (another window had the keyboard)
      if (modHeld(e) !== keyDown) held(modHeld(e));
    },
    { passive: true, capture: true },
  );
  // ⌘/Ctrl and the main button on any card puts it in use (a terminal's scrollback, a list, a map, an app)
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || !modHeld(e)) return;
      const t = e.target as Element | null;
      if (!t?.closest?.(".grid-viewport") || t.closest(".frame-header, .map-header, button, a, input, select, textarea")) return;
      const id = cardOf(t);
      if (id) putInUse(id);
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && expandedFile && !document.fullscreenElement) {
        if ((e.target as Element | null)?.closest?.(".cad-field, .cad-note-bar input")) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        closeExpandedFile(expandedFile);
        return;
      }
      if (e.key === (IS_MAC ? "Meta" : "Control")) held(true);
      if (e.key === "Enter" && modHeld(e) && !e.shiftKey && !e.altKey) {
        const t = e.target as HTMLElement | null;
        // a field takes its own ⌘↵ (the command bar asks the agent with it)
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        const under = pointer ? cardOf(document.elementFromPoint(pointer.x, pointer.y)) : null;
        const id = fullscreenCard() ?? getUi().engaged ?? under;
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        void toggleFullscreen(id);
      }
    },
    true,
  );
  window.addEventListener("keyup", (e) => {
    if (e.key === "Control" || e.key === "Meta") held(false);
  });
  window.addEventListener("blur", () => held(false));
  onFullscreen(() => {
    // the browser's own full screen came after all: one of them is enough
    if (document.fullscreenElement && expandedFile) return closeExpandedFile(expandedFile);
    const id = fullscreenCard();
    if (id) setUi({ engaged: id });
    else if (getUi().engaged) setUi({ engaged: null });
    root.classList.toggle("card-fullscreen", Boolean(id));
  });
}

/** for components: re-render when a card enters or leaves full screen */
export function onFullscreen(fn: () => void) {
  document.addEventListener("fullscreenchange", fn);
  document.addEventListener(FILE_EXPANSION, fn);
  return () => {
    document.removeEventListener("fullscreenchange", fn);
    document.removeEventListener(FILE_EXPANSION, fn);
  };
}
