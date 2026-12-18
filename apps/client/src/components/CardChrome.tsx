import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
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
      {children != null && <div className="header-actions">{children}</div>}
    </div>
  );
}

export function CardTray({ kind = "file", className, ...props }: HTMLAttributes<HTMLDivElement> & { kind?: "file" | "map" }) {
  const base = kind === "map" ? "map-tray" : "frame-tray";
  return <div className={className ? `${base} ${className}` : base} {...props} />;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tip?: string };

export function CardButton({ label, tip = label, className, ...props }: ButtonProps) {
  return <button type="button" className={className ? `icon-btn ${className}` : "icon-btn"} aria-label={label} data-tip={tip} {...props} />;
}

type Click = Pick<ButtonProps, "onClick">;

export function CardDock({ floating, onClick }: Click & { floating?: boolean }) {
  return (
    <CardButton className={floating ? "float-btn floating" : "float-btn"} label={floating ? "Dock into the section" : "Float freely"} onClick={onClick}>
      {floating ? "✥" : "⌗"}
    </CardButton>
  );
}

export function CardRemove({ label = "Remove", tip, onClick }: Click & { label?: string; tip?: string }) {
  return <CardButton className="is-remove" label={label} tip={tip} onClick={onClick}>✕</CardButton>;
}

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
