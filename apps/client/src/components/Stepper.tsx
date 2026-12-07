/**
 * One control for a number: a pill that reads less · the value with its unit · more (2026-12-06; DESIGN §5
 * Stepper, `#/design` → Entering a number). The value is typed in place and kept on Enter or on leaving; holding
 * a button repeats; ↑ ↓ step, Shift with them and PageUp / PageDown move ten steps, Home and End go to an end the
 * range has. It stands where a bare number field stood.
 *
 * From Creation's src/ui/Stepper.tsx (2026-12-04), itself from Vision's packages/ui/src/stepper.tsx (ADR-165).
 * Changed for Foundation: its tokens; − and + drawn as type; a range open at either end; a value that may be
 * unset (`unset` is then what stands in, drawn dim, and emptying the field clears it through `onClear`); and
 * extra attributes for the field (`field`), so a card's tests and tools still find it.
 */

import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { clampTo, parseEntry, stepValue } from "./stepperMath";
import "./stepper.css";

export function Stepper({
  label,
  value,
  unset,
  min,
  max,
  step = 1,
  unit,
  format,
  onChange,
  onClear,
  disabled = false,
  readOnly = false,
  className = "",
  field,
}: {
  /** the control's name, for a screen reader and the buttons ("Less wall", "More wall") */
  label: string;
  value: number | undefined;
  /** what stands in while there is no value of its own (a tool's default), drawn dim */
  unset?: number;
  min?: number;
  max?: number;
  step?: number;
  /** after the value ("mm", "runs") */
  unit?: string;
  /** how the value reads in the pill; its own digits by default */
  format?: (v: number) => string;
  onChange: (v: number) => void;
  /** the field emptied: back to no value of its own. Without it an empty field changes nothing */
  onClear?: () => void;
  disabled?: boolean;
  /** shown, never changed (a viewer) */
  readOnly?: boolean;
  className?: string;
  /** attributes for the field itself (data-…) */
  field?: InputHTMLAttributes<HTMLInputElement> & Record<`data-${string}`, string | undefined>;
}) {
  const range = { min, max, step };
  const own = value !== undefined;
  const at = value ?? unset ?? (Number.isFinite(min) ? (min as number) : 0);
  const shown = own || unset !== undefined ? (format ? format(at) : String(at)) : "";
  const off = disabled || readOnly;
  // the text while it is being typed; null shows the value
  const [text, setText] = useState<string | null>(null);
  const now = useRef(at);
  now.current = at;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  // a control switched off while a button is held stops repeating
  useEffect(() => {
    if (off) stop();
  }, [off]);

  /** steps, and says whether the value moved (at an end it does not) */
  const go = (n: number) => {
    const v = stepValue(now.current, n, range);
    if (v === now.current && own) return false;
    now.current = v;
    onChange(v);
    return true;
  };
  const hold = (n: number) => {
    stop();
    if (!go(n)) return;
    let fired = 0;
    const again = () => {
      if (stepValue(now.current, n, range) === now.current) return stop();
      go(n);
      fired++;
      timer.current = setTimeout(again, fired > 12 ? 35 : 80);
    };
    timer.current = setTimeout(again, 380);
  };
  const commit = () => {
    if (text === null) return;
    const typed = text;
    setText(null);
    if (typed.trim() === "") {
      if (own) onClear?.();
      return;
    }
    const v = parseEntry(typed);
    if (v === null) return;
    const next = clampTo(v, range);
    if (own && next === value) return;
    now.current = next;
    onChange(next);
  };
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    // the grid's own keys (⌫ removes a card, arrows move one) never see what is typed here
    e.stopPropagation();
    if (off) return;
    const by = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : e.key === "PageUp" ? 10 : e.key === "PageDown" ? -10 : 0;
    if (by) {
      e.preventDefault();
      commit();
      go(by * (e.shiftKey && Math.abs(by) === 1 ? 10 : 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      setText(null);
    } else if ((e.key === "Home" && Number.isFinite(min)) || (e.key === "End" && Number.isFinite(max))) {
      e.preventDefault();
      setText(null);
      const end = (e.key === "Home" ? min : max) as number;
      if (!own || end !== value) onChange(end);
    }
  };
  const press = (n: number) => ({
    onPointerDown: (e: PointerEvent) => {
      e.stopPropagation();
      if (e.button !== 0) return;
      e.preventDefault();
      hold(n);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    // a press from the keyboard or a screen reader has no pointer
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) go(n);
    },
  });

  return (
    <span className={`f-stepper${off ? " is-off" : ""}${own ? "" : " is-unset"} ${className}`} role="group" aria-label={label} aria-disabled={disabled || undefined} data-stepper>
      {!readOnly && (
        <button type="button" className="f-stepper-btn" aria-label={`Less ${label}`} tabIndex={-1} disabled={off || (own && Number.isFinite(min) && at <= (min as number))} {...press(-1)}>
          −
        </button>
      )}
      <span className="f-stepper-read">
        <input
          {...field}
          className="f-stepper-value"
          type="text"
          inputMode="decimal"
          role="spinbutton"
          aria-label={label}
          aria-valuenow={at}
          aria-valuemin={Number.isFinite(min) ? min : undefined}
          aria-valuemax={Number.isFinite(max) ? max : undefined}
          aria-valuetext={unit ? `${shown} ${unit}` : shown}
          value={text ?? (own ? shown : "")}
          placeholder={own ? undefined : shown}
          disabled={disabled}
          readOnly={readOnly}
          size={1}
          spellCheck={false}
          autoComplete="off"
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={key}
        />
        {unit && <span className="f-stepper-unit">{unit}</span>}
      </span>
      {!readOnly && (
        <button type="button" className="f-stepper-btn" aria-label={`More ${label}`} tabIndex={-1} disabled={off || (own && Number.isFinite(max) && at >= (max as number))} {...press(1)}>
          +
        </button>
      )}
    </span>
  );
}
