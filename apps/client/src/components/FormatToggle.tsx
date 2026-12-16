import { setFormatBarOpen, useFormatBarOpen } from "../lib/formatBar";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Formatting: a large A and a small one, the mark a text's look goes by; a rule under them while the row is out */
export function FormatGlyph({ open }: { open: boolean }) {
  return (
    <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden {...stroke}>
      <path d="M1.4 10.2L4.6 2.2l3.2 8M2.6 7.4h4" />
      <path d="M9.6 10.2l2.1-5.2 2.1 5.2M10.4 8.4h2.6" />
      {open && <path d="M1.4 12.6h12.4" strokeWidth="1.5" />}
    </svg>
  );
}

/**
 * The one button a card keeps for its formatting (2026-12-15, Josh: "you can make that menu collapsible to maintain
 * the minimal look of the interface"): on the card's bar, beside its other view toggles. Pressed, the formatting row
 * slides out under the card's foot (DESIGN §5 Card chrome 3) and stays out on every note and table, for this person,
 * until pressed again. `onOpen` is the card's own next step (a note puts the caret in its words, so the row shows).
 */
export function FormatToggle({ onOpen, ...data }: { onOpen?: (button: HTMLElement) => void } & { [k: `data-${string}`]: string | boolean | undefined }) {
  const open = useFormatBarOpen();
  return (
    <button
      type="button"
      className={"icon-btn format-toggle" + (open ? " is-on" : "")}
      aria-pressed={open}
      aria-label="Formatting"
      data-tip={open ? "Fold the formatting away" : "Formatting: bold, italic, headings, lists, colours"}
      data-format-toggle
      // the words keep their caret and selection while it is pressed
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        setFormatBarOpen(!open);
        if (!open) onOpen?.(e.currentTarget);
      }}
      {...data}
    >
      <FormatGlyph open={open} />
    </button>
  );
}
