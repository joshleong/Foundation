import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { camera, onCamera, toWorld } from "../state/camera";
import { HEADER_H } from "../state/store";
import { floorInsets, onUiChange } from "../state/ui";
import { flowScrollOf, onFlowScroll } from "../lib/flowScroll";

type BarProps = Omit<HTMLAttributes<HTMLDivElement>, "title" | "className" | "style"> & {
  kind?: "frame" | "table" | "map";
  title?: ReactNode;
  grip?: boolean;
};

/** A press between two controls belongs to the action row, too. */
export function isCardControl(target: EventTarget) {
  return target instanceof Element && !!target.closest("button, input, select, a, .header-actions");
}

/** Table and map headers count towards the grid's layout even at rest. */
export function CardBar({ kind = "frame", title, grip = true, children, ...props }: BarProps) {
  const frame = kind === "frame";
  return (
    <div
      className={frame ? "frame-header" : kind === "map" ? "table-header map-header" : "table-header"}
      style={frame ? undefined : { height: HEADER_H }}
      {...props}
    >
      {grip && (
        <div className={frame ? "grip mini" : "grip"} aria-hidden>
          <span />
          <span />
          {!frame && <span />}
        </div>
      )}
      {typeof title === "string" ? <span className={frame ? "frame-title" : "table-name"}>{title}</span> : title}
      {children}
    </div>
  );
}

/** Cards that mount together are all measured, then all written, before the frame is drawn: a read after another
 * pill's write lays the whole page out again, once for every card. */
interface Mounting {
  read(): void;
  fit(): void;
}
const mounting = new Set<Mounting>();
function measureMounted() {
  const all = [...mounting];
  mounting.clear();
  for (const pill of all) pill.read();
  for (const pill of all) pill.fit();
}

/** One selection, one set of tools. Keep presses (even between buttons) off the
 * drag surface, without stealing the editor's range on pointer-down. */
export function CardPill({ children, full, label = "Card tools", getScale }: {
  children: ReactNode;
  /** the way to see the card large (full screen, a table's sheet): last, past a hairline */
  full?: ReactNode;
  label?: string;
  getScale?: () => number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current;
    const card = pill?.parentElement;
    if (!pill || !card) return;
    // Read geometry on layout changes only. Track the corner in world coordinates
    // so a same-zoom pan can move the controls without forcing grid layout.
    const section = card.closest(".section-body");
    const grid = card.closest(".grid-viewport");
    const hud = grid?.querySelector<HTMLElement>(".hud-room");
    const dock = hud?.querySelector<HTMLElement>("[data-hud]");
    const flow = card.closest("[data-flow-scroller]")?.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId;
    // how far the pill reaches past the card's right edge (tokens.css)
    let out = 0;
    let floor = floorInsets();
    let width = 0;
    let height = 0;
    let buttons = 0;
    let row = 0;
    let hudHeight = 0;
    let corner = { x: 0, y: 0 };
    let scroll = 0;
    let roomBelow = Infinity;
    let roomLeft = Infinity;
    let roomRight = Infinity;
    let previous: { scale: number; start: number; end: number; lift: number; inside: boolean; up: boolean; towardRight: boolean } | undefined;
    const fit = () => {
      if (!width || !buttons) return;
      const zoom = getScale?.() || 1;
      const scale = Math.min(2, Math.max(1, 0.8 / zoom));
      const dy = flow ? flowScrollOf(flow) - scroll : 0;
      let left = roomLeft;
      let right = roomRight;
      let below = roomBelow + dy;
      if (grid && camera.width && camera.height) {
        const x = camera.x + corner.x * camera.scale;
        const y = camera.y + corner.y * camera.scale - dy * zoom;
        left = Math.min(left, (x - floor.left) / zoom);
        right = Math.min(right, (camera.width - floor.right - x) / zoom - width);
        below = Math.min(below, (camera.height - floor.bottom - hudHeight - y) / zoom);
      }
      // Never detach the controls when only a sliver is left. The pill leaves
      // with the face. The resize grip stands above it (App.css .map-resize).
      const span = (width + out) / scale;
      const start = Math.max(0, Math.min(Math.ceil(-left / scale), span - buttons));
      const end = Math.max(0, Math.min(Math.ceil((out - right) / scale), span - buttons));
      const lift = Math.max(0, Math.min(Math.ceil(-below / scale), height / scale - row - 8));
      const inside = below < scale * (row - 8);
      const up = below < scale * row * 2;
      const towardRight = left < right;
      if (previous && previous.scale === scale && previous.start === start && previous.end === end &&
        previous.lift === lift && previous.inside === inside && previous.up === up && previous.towardRight === towardRight) return;
      previous = { scale, start, end, lift, inside, up, towardRight };
      card.toggleAttribute("data-tools-inside", inside);
      card.toggleAttribute("data-tools-up", up);
      card.toggleAttribute("data-tools-left", towardRight);
      card.style.setProperty("--tools-start", `${start}px`);
      card.style.setProperty("--tools-end", `${end}px`);
      card.style.setProperty("--tools-lift", `${lift}px`);
      card.style.setProperty("--tools-scale", String(scale));
      card.style.setProperty("--tools-inset", `calc(${buttons}px + var(--space-3) - var(--card-tools-out) / ${scale})`);
      // Keep at least 240 logical pixels for a file tray. At smaller widths
      // give it its own line, even when the section has scaled the card down.
      const available = span - start - end;
      card.toggleAttribute("data-tools-wrap", available < buttons + 252);
      card.toggleAttribute("data-tools-overflow", available < buttons);
    };
    const read = () => {
      out = parseFloat(getComputedStyle(card).getPropertyValue("--card-tools-out")) || 0;
      width = card.offsetWidth;
      height = card.clientHeight;
      buttons = pill.offsetWidth;
      row = pill.offsetHeight;
      // When the dock wraps, its first line sits above the usual bottom band.
      hudHeight = (hud?.offsetHeight ?? 0) - Math.min(0, dock?.offsetTop ?? 0);
      scroll = flow ? flowScrollOf(flow) : 0;
      const face = card.getBoundingClientRect();
      corner = toWorld(face.left - camera.left, face.bottom - camera.top);
      if (section) {
        const bounds = section.getBoundingClientRect();
        const zoom = face.width / width || 1;
        roomBelow = (bounds.bottom - face.bottom) / zoom;
        roomLeft = (face.left - bounds.left) / zoom;
        roomRight = (bounds.right - face.right) / zoom;
      }
      previous = undefined;
    };
    const measure = () => {
      read();
      fit();
    };
    const first: Mounting = { read, fit };
    if (!mounting.size) queueMicrotask(measureMounted);
    mounting.add(first);
    const observer = new ResizeObserver(measure);
    if (section) observer.observe(section);
    if (hud) observer.observe(hud);
    if (dock) observer.observe(dock);
    observer.observe(card);
    observer.observe(pill);
    // A flow can scroll past a section edge without changing card dimensions.
    const edges = section && new IntersectionObserver(measure, { root: section, rootMargin: "0px 0px -72px", threshold: [0, 1] });
    edges?.observe(card);
    const off = getScale ? onCamera(fit) : undefined;
    const offUi = grid && onUiChange((_, ui) => {
      floor = floorInsets(ui);
      fit();
    });
    const offFlow = flow && onFlowScroll((id, what) => {
      if (id === flow && what === "shown") fit();
    });
    return () => {
      mounting.delete(first);
      off?.();
      offUi?.();
      if (offFlow) offFlow();
      observer.disconnect();
      edges?.disconnect();
      card.style.removeProperty("--tools-scale");
      card.style.removeProperty("--tools-inset");
      card.style.removeProperty("--tools-start");
      card.style.removeProperty("--tools-end");
      card.style.removeProperty("--tools-lift");
      card.removeAttribute("data-tools-wrap");
      card.removeAttribute("data-tools-overflow");
      card.removeAttribute("data-tools-left");
      card.removeAttribute("data-tools-up");
      card.removeAttribute("data-tools-inside");
    };
  }, [getScale]);
  return (
    <div
      ref={ref}
      className="card-pill header-actions"
      data-touch-own
      role="group"
      aria-label={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {children}
      {full && (
        <>
          <span className="card-pill-line" aria-hidden />
          {full}
        </>
      )}
    </div>
  );
}

export function CardTray({ kind = "file", className, ...props }: HTMLAttributes<HTMLDivElement> & { kind?: "file" | "map" }) {
  const base = kind === "map" ? "map-tray" : "frame-tray";
  return <div data-touch-own className={className ? `${base} ${className}` : base} {...props} />;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tip?: string };

export function CardButton({ label, tip = label, className, ...props }: ButtonProps) {
  return <button type="button" className={className ? `icon-btn ${className}` : "icon-btn"} aria-label={label} data-tip={tip} {...props} />;
}

type Click = Pick<ButtonProps, "onClick">;

export function CardRestore({ onClick }: Click) {
  return <CardButton label="Restore" data-card-restore onClick={onClick}>▢</CardButton>;
}

export function CardMore({ onClick }: Click) {
  return (
    <CardButton className="frame-more" label="More" aria-haspopup="menu" data-card-more onClick={onClick}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden fill="currentColor">
        <circle cx="3.5" cy="8" r="1.3" />
        <circle cx="8" cy="8" r="1.3" />
        <circle cx="12.5" cy="8" r="1.3" />
      </svg>
    </CardButton>
  );
}
