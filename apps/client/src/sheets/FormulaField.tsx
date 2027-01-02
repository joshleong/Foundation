/**
 * A line a cell is written in: in the formula bar and over the cell itself (sheets/Sheet.tsx). It grows with what is
 * typed, takes line breaks, and colours each cell a formula names as the sheet outlines it. The words are drawn by a
 * copy behind a clear textarea, so the caret, the keys and a screen reader have an ordinary field.
 */
import { useLayoutEffect, useMemo, type KeyboardEvent, type RefObject } from "react";
import { refsIn } from "./sheetRefs";

export interface Typed {
  text: string;
  caret: number;
}

export function FormulaField({ value, caret, field, onType, onCaret, label, readOnly, placeholder, ...rest }: {
  value: string;
  /** where the caret goes after a change the person didn't type (a function taken, a cell pointed at); null: leave it */
  caret: number | null;
  field: RefObject<HTMLTextAreaElement | null>;
  onType(t: Typed): void;
  onCaret(at: number): void;
  label: string;
  readOnly?: boolean;
  placeholder?: string;
  onKeyDown(e: KeyboardEvent): void;
  onFocus?(): void;
  onBlur?(): void;
} & { [k: `data-${string}`]: string | boolean | undefined }) {
  const refs = useMemo(() => refsIn(value), [value]);
  useLayoutEffect(() => {
    const el = field.current;
    if (caret !== null && el && document.activeElement === el && el.selectionStart !== caret) el.setSelectionRange(caret, caret);
  }, [caret, value, field]);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const r of refs) {
    if (r.from > at) parts.push(value.slice(at, r.from));
    parts.push(
      <span key={r.from} className="sheet-ref" data-tint={r.tint}>
        {r.text}
      </span>,
    );
    at = r.to;
  }
  parts.push(value.slice(at));
  return (
    <div className="sheet-field">
      <div className="sheet-field-ink" aria-hidden>
        {parts}
        {/* a last empty line has a height too */}
        {"\u200b"}
      </div>
      <textarea
        ref={field}
        rows={1}
        value={value}
        readOnly={readOnly}
        placeholder={placeholder}
        aria-label={label}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        onChange={(e) => onType({ text: e.target.value, caret: e.target.selectionStart })}
        onSelect={(e) => onCaret(e.currentTarget.selectionStart)}
        {...rest}
      />
    </div>
  );
}
