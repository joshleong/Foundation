import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { onCamera } from "../state/camera";
import { HEADER_H } from "../state/store";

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
export function CardBar({ kind = "frame", title, grip = true, ...props }: BarProps) {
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
    </div>
  );
}

/** One selection, one set of tools. Keep presses (even between buttons) off the
 * drag surface, without stealing the editor's range on pointer-down. */
export function CardPill({ children, label = "Card tools", getScale }: {
  children: ReactNode;
  label?: string;
  getScale?: () => number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current;
    const card = pill?.parentElement;
    if (!pill || !card) return;
    // Read geometry on layout changes only. Panning must never force grid layout.
    const section = card.closest(".section-body");
    let width = 0;
    let buttons = 0;
    let roomBelow = Infinity;
    let last = 0;
    const fit = () => {
      const scale = Math.min(2, Math.max(1, 0.8 / (getScale?.() || 1)));
      if (scale === last) return;
      last = scale;
      // Leave the section's clipping intact. At its lower edge the second
      // row can open upwards and the main pill can sit just inside the face.
      card.toggleAttribute("data-tools-inside", roomBelow < scale * 32);
      card.toggleAttribute("data-tools-up", roomBelow < scale * 80);
      card.style.setProperty("--tools-scale", String(scale));
      card.style.setProperty("--tools-inset", `calc(${buttons}px + var(--space-3) + var(--space-6) / ${scale})`);
      // Keep at least 240 logical pixels for a file tray. At smaller widths
      // give it its own line, even when the section has scaled the card down.
      card.toggleAttribute("data-tools-wrap", (width - 24) / scale < buttons + 252);
      card.toggleAttribute("data-tools-overflow", (width - 24) / scale < buttons);
    };
    const measure = () => {
      width = card.clientWidth;
      buttons = pill.offsetWidth;
      if (section) {
        const face = card.getBoundingClientRect();
        const bounds = section.getBoundingClientRect();
        const zoom = face.width / card.offsetWidth || 1;
        roomBelow = (bounds.bottom - face.bottom) / zoom;
        // When the tray is wider than its card, grow towards the section's centre.
        card.toggleAttribute("data-tools-left", face.left - bounds.left < bounds.right - face.right);
      }
      last = 0;
      fit();
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (section) observer.observe(section);
    observer.observe(card);
    observer.observe(pill);
    // A flow can scroll past a section edge without changing card dimensions.
    const edges = section && new IntersectionObserver(measure, { root: section, rootMargin: "0px 0px -72px", threshold: [0, 1] });
    edges?.observe(card);
    const off = getScale ? onCamera(fit) : undefined;
    return () => {
      off?.();
      observer.disconnect();
      edges?.disconnect();
      card.style.removeProperty("--tools-scale");
      card.style.removeProperty("--tools-inset");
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
