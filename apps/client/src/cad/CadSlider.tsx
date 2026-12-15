/**
 * A slider drawn with care (2026-12-13, Josh: "the CAD design card can use a little more detailed love on the sliders"):
 * a groove with what stays drawn solid and what goes faint, ticks at the quarters (the half a little taller), a thumb
 * with a grip, and the value said beside it. It is a slider to a screen reader and to the keys: arrows step a
 * two-hundredth, Shift a twentieth, Page a tenth, Home and End the ends; a double-click goes to the half.
 */
import { useRef, type CSSProperties } from "react";

export function CadSlider({
  value,
  min = 0,
  max = 1,
  onChange,
  label,
  valueText,
  keep = "low",
  className,
  tip,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange(v: number): void;
  label: string;
  /** the value as words, for the readout and a screen reader */
  valueText: string;
  /** which side of the thumb is drawn solid: what stays */
  keep?: "low" | "high";
  className?: string;
  tip?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const at = (value - min) / (max - min || 1);
  const fromPointer = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    return clamp(min + ((x - r.left) / Math.max(1, r.width)) * (max - min));
  };
  const span = max - min;
  return (
    <div
      ref={track}
      className={`cad-slider is-keep-${keep}${className ? ` ${className}` : ""}`}
      style={{ "--at": `${(at * 100).toFixed(2)}%` } as CSSProperties}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Number(value.toFixed(4))}
      aria-valuetext={valueText}
      data-tip={tip}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.focus();
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add("is-held");
        onChange(fromPointer(e.clientX));
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && onChange(fromPointer(e.clientX))}
      onPointerUp={(e) => e.currentTarget.classList.remove("is-held")}
      onPointerCancel={(e) => e.currentTarget.classList.remove("is-held")}
      onDoubleClick={() => onChange(clamp(min + span / 2))}
      onKeyDown={(e) => {
        const step = e.shiftKey ? span / 20 : span / 200;
        const to =
          e.key === "ArrowRight" || e.key === "ArrowUp" ? value + step
          : e.key === "ArrowLeft" || e.key === "ArrowDown" ? value - step
          : e.key === "PageUp" ? value + span / 10
          : e.key === "PageDown" ? value - span / 10
          : e.key === "Home" ? min
          : e.key === "End" ? max
          : null;
        if (to === null) return;
        e.preventDefault();
        e.stopPropagation();
        onChange(clamp(to));
      }}
    >
      <span className="cad-slider-groove" aria-hidden>
        <span className="cad-slider-fill" />
      </span>
      {[0.25, 0.5, 0.75].map((t) => (
        <span key={t} className={`cad-slider-tick${t === 0.5 ? " is-half" : ""}${t < at ? " is-passed" : ""}`} style={{ left: `${t * 100}%` }} aria-hidden />
      ))}
      <span className="cad-slider-thumb" aria-hidden>
        <i />
      </span>
    </div>
  );
}
