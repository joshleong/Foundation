import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { COLS, NAV_KEYS, PAGE_COLS, layoutMenu, menuPages, nextLine, nextSpot, placeMenu, type Counts, type LineSpot, type MenuCol, type MenuItem, type NavKey, type Spot, type Zone } from "./menuLayout";
import { MenuGlyph, markOf } from "./menuGlyphs";
import "./menu-glyphs.css";
import { FLOWFORM } from "../backend/line";

/**
 * App-wide right-click menu. Anyone can call openContextMenu(x, y, items);
 * a single ContextMenuView at the app root renders it.
 *
 * A plain list of items is a list. Items that name a `group` make the
 * section's menu (menuLayout.ts): rows across the top, **Add**, **Live** and **Logic** as
 * columns side by side, and the grid's own actions as a row of icon
 * buttons across the bottom, each naming itself on roll-over (`data-tip`).
 *
 * Keys: the arrows move through it (within a column, across to the other,
 * down to the icon row and along it), Home and End jump, Enter or Space does
 * what has the keyboard, Esc closes.
 */

export type { MenuItem } from "./menuLayout";

/**
 * What a menu is for (2026-12-04, Josh: "There should be another visual indicator below the cursor that you are
 * opening another type of context menu … comes up to the note to telegraph the different context menu, please do
 * that in other places of the interface as well"). The menu says it in a tab across its top, just under the
 * pointer ("Text · Meeting notes", "Section · B2", "Empty cell · C3"); the thing it's for takes a ring that closes
 * in on it while the menu is open; and a ring blooms under the pointer as it opens. Every menu names its scope.
 */
export interface MenuScope {
  /** what kind of thing: "Text", "Note", "Section", "Cell"… */
  kind: string;
  /** which one: its name or its place. A card menu's first heading, when it's the same, moves up into the tab */
  name?: string;
  /** the thing itself, ringed while its menu is open (by default: what was right-clicked) */
  el?: Element | null;
  /** the menu closed and nothing in it was chosen (Esc, a press outside it): put things back as they were */
  onDismiss?: () => void;
}

interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
  scope?: MenuScope;
  /** counts opens, so the bloom plays again when one menu replaces another */
  n: number;
  /** the card on the grid a right-click asked about: the menu opens clear of it (menuLayout.ts placeMenu) */
  card?: Element | null;
}

let current: MenuState | null = null;
let opened = 0;
/** an item ran: the close that follows isn't a dismissal */
let acted = false;
const listeners = new Set<() => void>();
const openers = new Set<() => void>();

/** what had the focus when the last press began (window, capture: before the press itself moves it) */
let pressFocus: { el: Element | null; t: number } | null = null;
/**
 * What had the focus before the menu was asked for: a right press on words can put the caret in them on its way to
 * the menu, and a menu closed with nothing chosen puts that back as it was.
 */
export function focusBeforeMenu(): Element | null {
  return pressFocus && performance.now() - pressFocus.t < 1500 ? pressFocus.el : document.activeElement;
}
if (typeof window !== "undefined")
  window.addEventListener("pointerdown", () => void (pressFocus = { el: document.activeElement, t: performance.now() }), true);

/** what was last right-clicked, while its menu is being opened (the scope's ring when it names no element) */
let lastTarget: { el: Element; t: number } | null = null;
if (typeof window !== "undefined")
  window.addEventListener("contextmenu", (e) => {
    if (e.target instanceof Element) lastTarget = { el: e.target, t: performance.now() };
  }, true);

export function openContextMenu(x: number, y: number, items: MenuItem[], scope?: MenuScope) {
  // one menu replacing another: the first is dismissed
  if (current && !acted) current.scope?.onDismiss?.();
  acted = false;
  // named (or named as none: a canvas draws what it's for itself), or else what was just right-clicked
  const clicked = lastTarget && performance.now() - lastTarget.t < 100 ? lastTarget.el : null;
  const el = scope && "el" in scope ? scope.el : clicked;
  // a right-click on a card (not a menu a button opened under itself, and not the paper's)
  const card = clicked && el?.closest("[data-obj-id]") ? (el.closest(".frame-card, .table-card, .map-card") ?? el) : null;
  current = { x, y, items, scope: scope ? { ...scope, el } : undefined, n: ++opened, card };
  for (const fn of openers) fn();
  for (const fn of listeners) fn();
}

/** a menu has the keys (one that is fading has given them back) */
export const contextMenuOpen = () => current !== null;

export function closeContextMenu() {
  if (!current) return;
  const was = current;
  current = null;
  // the keyboard leaves the menu with it: a button fading out can't still be pressed by the next Enter
  const f = document.activeElement as HTMLElement | null;
  if (f?.closest?.(".context-menu")) f.blur();
  if (!acted) was.scope?.onDismiss?.();
  acted = false;
  for (const fn of listeners) fn();
}

/** told when a menu opens (the grid ends a press that hadn't become a pan: what follows is the menu's) */
export function onContextMenuOpen(fn: () => void): () => void {
  openers.add(fn);
  return () => void openers.delete(fn);
}

/** an icon as its drawing (menuGlyphs.tsx); one with none is set as type. The Beta line keeps the characters. */
function Glyph({ item }: { item: Pick<MenuItem, "icon" | "mark"> }) {
  const mark = FLOWFORM && item.icon !== "🗑" ? undefined : markOf(item.icon, item.mark);
  return mark ? <MenuGlyph mark={mark} /> : <>{item.icon ?? ""}</>;
}

/** a panel's mark on the menu's index: what you add, what is live, logic on the wires, the form tools */
function PageMark({ col }: { col: MenuCol }) {
  const p = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (col === "add")
    return (
      <svg {...p}>
        <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
        <path d="M8 5.5v5M5.5 8h5" />
      </svg>
    );
  if (col === "live")
    return (
      <svg {...p}>
        <circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" />
        <path d="M4.2 11.8a5.4 5.4 0 0 1 0-7.6M11.8 4.2a5.4 5.4 0 0 1 0 7.6" />
      </svg>
    );
  if (col === "machines")
    return (
      <svg {...p}>
        <rect x="2" y="3" width="12" height="8" rx="1.5" />
        <path d="M6 13.5h4M8 11v2.5" />
      </svg>
    );
  if (col === "make")
    return (
      <svg {...p}>
        <circle cx="8" cy="5" r="2.5" />
        <path d="M3.5 13.5c.6-2.6 2.3-4 4.5-4s3.9 1.4 4.5 4" />
      </svg>
    );
  if (col === "logic")
    return (
      <svg {...p}>
        <circle cx="3.5" cy="4" r="1.5" />
        <circle cx="3.5" cy="12" r="1.5" />
        <circle cx="12.5" cy="8" r="1.5" />
        <path d="M5 4h2.5c1.5 0 1.5 4 3.5 4M5 12h2.5c1.5 0 1.5-4 3.5-4" />
      </svg>
    );
  return (
    <svg {...p}>
      <path d="M9.5 2.5a3.5 3.5 0 0 0-3.3 4.7L2.5 11v2.5H5l3.8-3.7a3.5 3.5 0 0 0 4.6-4.2l-2 2-1.8-.4-.4-1.8 2-2a3.5 3.5 0 0 0-1.7-.9z" />
    </svg>
  );
}

/** what's inside the menu: the list, or the zones of a grouped one. `onRun` is called before an item acts (the menu closes). */
export function MenuBody({ items, onRun }: { items: MenuItem[]; onRun?: () => void }) {
  const lay = layoutMenu(items);
  // a grouped menu shows one page of its columns at a time (menuLayout.ts menuPages), with an index of dots under it
  const pages = menuPages(lay);
  const [pageAt, setPageAt] = useState(0);
  const dir = useRef(1);
  const pagesEl = useRef<HTMLDivElement>(null);
  const page = pages[Math.min(pageAt, pages.length - 1)];
  const turn = useCallback(
    (by: number, focus = false) => {
      setPageAt((p) => {
        const to = Math.max(0, Math.min(pages.length - 1, p + by));
        if (to !== p) dir.current = by;
        return to;
      });
      // the keyboard goes with the page: its first row
      if (focus) requestAnimationFrame(() => pagesEl.current?.querySelector<HTMLButtonElement>(".menu-page button:not(:disabled)")?.focus());
    },
    [pages.length],
  );
  // the wheel or a two-finger swipe over the pages turns them (one page a gesture); a finger dragged across does too
  const wheelAt = useRef(0);
  useEffect(() => {
    const el = pagesEl.current;
    if (!el || pages.length < 2) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 8 || performance.now() - wheelAt.current < 260) return;
      wheelAt.current = performance.now();
      turn(d > 0 ? 1 : -1);
    };
    const key = (e: Event) => turn((e as CustomEvent<number>).detail, true);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("menu-turn", key);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("menu-turn", key);
    };
  }, [pages.length, turn]);
  const swipe = useRef<{ x: number; id: number } | null>(null);
  const run = (item: MenuItem) => () => {
    acted = true;
    onRun?.();
    item.action?.();
  };
  const cls = (item: MenuItem, base: string) => base + (item.danger ? " danger" : "") + (item.agent ? " is-agent" : "") + (item.disabled ? " disabled" : "") + (item.on ? " is-on" : "");
  // a line's key is written after its name, two spaces on (`Remove  Del`): it stands at the line's end, quieter
  const named = (label = "") => {
    const [name, key] = FLOWFORM ? [label] : label.split("  ");
    return key ? (
      <>
        {name}
        <span className="menu-key">{key}</span>
      </>
    ) : (
      label
    );
  };
  const row = (item: MenuItem, i: number, zone: Zone, line?: number) => (
    <button key={i} className={cls(item, "menu-item") + (item.face ? " has-face" : "")} data-zone={zone} data-line={line} data-at={0} data-tip={item.hint ?? (zone !== "top" && (item.label?.length ?? 0) > 12 ? item.label : undefined)} disabled={item.disabled} onClick={run(item)}>
      <span className="menu-icon">{item.face ?? <Glyph item={item} />}</span>
      {item.sub ? (
        <span className="menu-two">
          <span className="menu-two-label">{item.label}</span>
          <span className="menu-two-sub">{item.sub}</span>
        </span>
      ) : zone === "top" ? (
        named(item.label)
      ) : (
        <span className="menu-label">{item.label}</span>
      )}
    </button>
  );
  // no words on an icon button: it names itself on roll-over (shell/Tip.tsx), and to a screen reader
  // (one that can't be used stays a live element, so it can still say what it is)
  const iconBtn = (item: MenuItem, i: number, zone: Zone, line?: number, at?: number) => (
    <button
      key={i}
      className={cls(item, "menu-iconbtn") + (item.short ? " is-word" : "") + (item.gap ? " is-gap" : "")}
      data-zone={zone}
      data-line={line}
      data-at={at}
      data-tip={item.label}
      aria-label={item.label}
      aria-pressed={item.on === undefined ? undefined : item.on}
      aria-disabled={item.disabled || undefined}
      onClick={item.disabled ? undefined : run(item)}
    >
      {item.short && item.mark && !FLOWFORM && <MenuGlyph mark={item.mark} />}
      {item.short ?? item.glyph ?? <Glyph item={item} />}
    </button>
  );

  // a plain list, its rows gathered into lines of buttons; each thing that takes the keyboard knows its line
  const plain = () => {
    const out: React.ReactNode[] = [];
    let line = -1;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.divider) out.push(<div key={i} className="menu-divider" />);
      else if (item.heading)
        out.push(
          // a long name never widens the menu: it ends in … and the whole of it is on roll-over
          <div key={i} className="menu-heading" data-tip={item.heading.length > 28 ? item.heading : undefined}>
            {item.heading}
          </div>,
        );
      else if (item.row) {
        const start = i;
        const strip: MenuItem[] = [];
        while (i < items.length && items[i].row === item.row && !items[i].divider && !items[i].heading) strip.push(items[i++]);
        i--;
        line++;
        const l = line;
        out.push(
          <div key={start} className="menu-strip" role="group">
            {strip.map((it, k) => iconBtn(it, start + k, "top", l, k))}
          </div>,
        );
      } else if (item.tiles) {
        const start = i;
        const block: MenuItem[] = [];
        while (i < items.length && items[i].tiles === item.tiles && !items[i].divider && !items[i].heading) block.push(items[i++]);
        i--;
        const first = line + 1;
        line += Math.ceil(block.length / 2);
        out.push(
          <div key={start} className="menu-tiles" role="group">
            {block.map((it, k) => (
              <button key={k} className={cls(it, "menu-item menu-tile")} data-zone="top" data-line={first + (k >> 1)} data-at={k & 1} data-tip={it.hint} disabled={it.disabled} aria-pressed={it.on === undefined ? undefined : it.on} onClick={run(it)}>
                <span className="menu-icon">{it.glyph ?? <Glyph item={it} />}</span>
                {it.label}
              </button>
            ))}
          </div>,
        );
      } else out.push(row(item, i, "top", ++line));
    }
    return out;
  };

  return (
    <>
        {!lay.grouped ? (
          plain()
        ) : (
          <>
            {lay.top.map((item, i) => row(item, i, "top"))}
            {page && (
              <div
                ref={pagesEl}
                className="menu-pages"
                data-menu-pages={pages.length}
                data-menu-page={pageAt}
                onPointerDown={(e) => e.pointerType !== "mouse" && (swipe.current = { x: e.clientX, id: e.pointerId })}
                onPointerUp={(e) => {
                  const s = swipe.current;
                  swipe.current = null;
                  if (s && s.id === e.pointerId && Math.abs(e.clientX - s.x) > 40) turn(e.clientX < s.x ? 1 : -1);
                }}
              >
                <div className="menu-page-head">
                  <div className="menu-heading">
                    {page.caption}
                    {page.parts > 1 && <span className="menu-page-part">{` ${page.part} of ${page.parts}`}</span>}
                  </div>
                </div>
                {/* rows of two, read across, or one to a line (menuLayout.ts MenuPage.cols) */}
                <motion.div key={pageAt} className={"menu-page menu-col" + (page.cols === 1 ? " is-one" : "")} data-cols={page.cols} data-menu-col={page.col} role="group" aria-label={page.caption} initial={{ x: dir.current * 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 520, damping: 38 }}>
                  {page.items.map((item, i) => row(item, i, page.col))}
                </motion.div>
                {pages.length > 1 && (
                  // the index of the menu's panels (2026-12-09, Josh: "a small index of the other panels as well, with
                  // icons describing each"): one mark for each panel, named on roll-over; a panel that runs over
                  // several pages shows a dot for each page beside its mark. The arrows sit at its right, bottom right
                  // of the menu, and [ and ] (or Page Up and Page Down) turn the page from the keyboard (2026-12-10)
                  <div className="menu-page-foot">
                    <div className="menu-dots" role="tablist" aria-label="Panels">
                      {pages.map((p, i) => (
                        <button key={i} type="button" role="tab" tabIndex={-1} aria-selected={i === pageAt} aria-label={`${p.caption}${p.parts > 1 ? ` ${p.part} of ${p.parts}` : ""}`} data-tip={p.caption} className={"menu-dot" + (p.part === 1 ? " is-mark" : "") + (i === pageAt ? " is-on" : "") + (p.part === 1 && i > 0 ? " is-first" : "")} data-menu-dot={i} onClick={() => turn(i - pageAt)}>
                          {p.part === 1 && <PageMark col={p.col} />}
                        </button>
                      ))}
                    </div>
                    <div className="menu-page-turn">
                      <button type="button" className="menu-page-arrow" aria-label="The page before" data-tip="The page before  [" disabled={pageAt === 0} onClick={() => turn(-1)} tabIndex={-1}>
                        ‹
                      </button>
                      <button type="button" className="menu-page-arrow" aria-label="The next page" data-tip="The next page  ]" disabled={pageAt >= pages.length - 1} onClick={() => turn(1)} tabIndex={-1}>
                        ›
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {lay.grid.length > 0 && (
              <div className="menu-iconrow" role="group" aria-label="This section on the grid">
                {lay.grid.map((item, i) => iconBtn(item, i, "grid"))}
              </div>
            )}
          </>
        )}
    </>
  );
}

/** the tab across a menu's top: what it's for, and which one */
export function MenuScopeTab({ kind, name }: { kind: string; name?: string }) {
  return (
    <div className="menu-scope" aria-label={`${kind}${name ? `: ${name}` : ""}`} data-tip={name && name.length > 28 ? name : undefined}>
      <span className="menu-scope-kind">{kind}</span>
      {name && <span className="menu-scope-name">{name}</span>}
    </div>
  );
}

const MARGIN = 12;

export function ContextMenuView() {
  const [menu, setMenu] = useState<MenuState | null>(current);
  const el = useRef<HTMLDivElement>(null);
  /** the column the keyboard was last in: coming back up from the icon row returns to it */
  const lastCol = useRef<MenuCol>("add");

  useEffect(() => {
    const fn = () => setMenu(current);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    lastCol.current = "add";
    const close = () => closeContextMenu();
    const targets = (zone: Zone) => [...(el.current?.querySelectorAll<HTMLButtonElement>(`button[data-zone="${zone}"]:not(:disabled):not([aria-disabled="true"])`) ?? [])];
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeContextMenu();
        return;
      }
      // [ and ] (or Page Up and Page Down) turn a grouped menu's page, wherever the keyboard is in it
      const turnBy = e.key === "]" || e.key === "PageDown" ? 1 : e.key === "[" || e.key === "PageUp" ? -1 : 0;
      if (turnBy && !e.ctrlKey && !e.metaKey && !e.altKey && el.current?.querySelector(".menu-pages")) {
        e.preventDefault();
        e.stopPropagation();
        el.current.querySelector(".menu-pages")!.dispatchEvent(new CustomEvent("menu-turn", { detail: turnBy }));
        return;
      }
      if (!NAV_KEYS.includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      // the menu has the arrows while it's open (the grid would pan with them)
      e.preventDefault();
      e.stopPropagation();
      const focused0 = document.activeElement as HTMLButtonElement | null;
      if (!layoutMenu(menu.items).grouped) {
        // a plain menu: lines of one (a row) or of several (a line of buttons)
        const usable = targets("top");
        const lines: HTMLButtonElement[][] = [];
        for (const b of usable) (lines[Number(b.dataset.line)] ??= []).push(b);
        const lens = Array.from({ length: lines.length }, (_, r) => lines[r]?.length ?? 0);
        const inMenu = focused0 && el.current?.contains(focused0) && focused0.dataset.line !== undefined;
        const at: LineSpot | null = inMenu ? { r: Number(focused0!.dataset.line), c: Math.max(0, lines[Number(focused0!.dataset.line)]?.indexOf(focused0!) ?? 0) } : null;
        const to = nextLine(lens, at, e.key as NavKey);
        if (to) lines[to.r]?.[to.c]?.focus({ preventScroll: false });
        return;
      }
      const zones = Object.fromEntries((["top", ...COLS, "grid"] as Zone[]).map((z) => [z, targets(z)])) as Record<Zone, HTMLButtonElement[]>;
      const counts = Object.fromEntries(Object.entries(zones).map(([z, b]) => [z, b.length])) as Counts;
      const focused = document.activeElement as HTMLButtonElement | null;
      const zone = focused && el.current?.contains(focused) ? (focused.dataset.zone as Zone | undefined) : undefined;
      const at: Spot | null = zone ? { zone, i: zones[zone].indexOf(focused!) } : null;
      // on a page's rows of two: left and right walk along (past the edge they turn the page), up and down move a row
      // (past the top or the bottom they go on to what's above or below)
      const pageRows = zone && at && (COLS as readonly string[]).includes(zone) ? [...(el.current?.querySelectorAll<HTMLButtonElement>(".menu-page .menu-item") ?? [])] : [];
      const k = pageRows.indexOf(focused!);
      if (k >= 0 && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const to = pageRows[k + (e.key === "ArrowRight" ? 1 : -1)];
        if (to && !to.disabled) to.focus({ preventScroll: false });
        else el.current?.querySelector(".menu-pages")?.dispatchEvent(new CustomEvent("menu-turn", { detail: e.key === "ArrowRight" ? 1 : -1 }));
        return;
      }
      if (k >= 0 && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        const across = Number(el.current?.querySelector<HTMLElement>(".menu-page")?.dataset.cols) || PAGE_COLS;
        const to = pageRows[k + (e.key === "ArrowDown" ? across : -across)];
        if (to && !to.disabled) return void to.focus({ preventScroll: false });
        // off the page: as if from its last row going down, or its first going up
        at!.i = e.key === "ArrowDown" ? zones[zone!].length - 1 : 0;
      }
      const to = nextSpot(counts, at && at.i >= 0 ? at : null, e.key as NavKey, lastCol.current);
      if (!to) return;
      if ((COLS as readonly string[]).includes(to.zone)) lastCol.current = to.zone as MenuCol;
      zones[to.zone][to.i]?.focus({ preventScroll: false });
    };
    // the wheel outside the menu closes it (the grid would move under it); over its pages it turns them (MenuBody)
    const wheelClose = (e: WheelEvent) => {
      if (!(e.target instanceof Element && e.target.closest(".menu-pages"))) close();
    };
    window.addEventListener("wheel", wheelClose, { passive: true });
    window.addEventListener("keydown", key, { capture: true });
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("wheel", wheelClose);
      window.removeEventListener("keydown", key, { capture: true });
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  // keep the menu inside the window: measured once it's laid out (its size depends on its labels and its columns),
  // before it's painted. offsetWidth/Height are the laid-out size, whatever its entrance is doing to its scale.
  useLayoutEffect(() => {
    const m = el.current;
    if (!menu || !m) return;
    const { x, y } = placeMenu(menu, { w: m.offsetWidth, h: m.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }, menu.card?.isConnected ? menu.card.getBoundingClientRect() : null, MARGIN);
    m.style.left = `${x}px`;
    m.style.top = `${y}px`;
  }, [menu]);

  // the thing the menu is for wears a ring while it's open
  const scopeEl = menu?.scope?.el;
  useEffect(() => {
    if (!scopeEl) return;
    // an attribute, not a class: the thing re-rendering (words losing the focus to the menu) would drop a class
    scopeEl.setAttribute("data-menu-for", "");
    return () => scopeEl.removeAttribute("data-menu-for");
  }, [scopeEl, menu?.n]);

  const lay = menu ? layoutMenu(menu.items) : null;
  const scope = menu?.scope;
  // a card menu's first heading is its name: with the name in the tab, it isn't said twice
  const items = menu && scope?.name && menu.items[0]?.heading === scope.name ? menu.items.slice(menu.items[1]?.divider ? 2 : 1) : menu?.items;

  return (
    <>
      {/* outside the presence below: gone the moment the menu closes, not when its fade ends, so the press that
          follows a choice is never taken by a menu that has already gone. A press outside closes it and does nothing
          else: it does not take the focus from where it was, and it does not reach the grid (no pan, no click) */}
      {menu && (
        <div
          className="menu-backdrop"
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            closeContextMenu();
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            closeContextMenu();
          }}
        />
      )}
    <AnimatePresence>
      {menu && lay && (
        <>
          {/* under the pointer, as it opens: a ring blooms, so a menu is seen to come from this spot */}
          <motion.div
            key={`bloom${menu.n}`}
            className="menu-bloom"
            aria-hidden
            style={{ left: menu.x, top: menu.y }}
            initial={{ scale: 0.35, opacity: 0.9 }}
            animate={{ scale: 1, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: [0.2, 0.8, 0.2, 1] }}
          />
          <motion.div
            key="menu"
            ref={el}
            className={"context-menu" + (lay.grouped ? " is-grouped" : "")}
            role="menu"
            style={{ left: menu.x, top: menu.y }}
            initial={{ opacity: 0, scale: 0.86, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            // chosen from, it is out of the way at once: a press while it fades is for what is under it
            exit={{ opacity: 0, scale: 0.94, y: -4, pointerEvents: "none" }}
            transition={{ type: "spring", stiffness: 550, damping: 32 }}
          >
            {scope && <MenuScopeTab kind={scope.kind} name={scope.name} />}
            {/* a menu opened while the last one fades is a new one: it starts on its first page */}
            <MenuBody key={menu.n} items={items ?? []} onRun={closeContextMenu} />
          </motion.div>
        </>
      )}
    </AnimatePresence>
    </>
  );
}
