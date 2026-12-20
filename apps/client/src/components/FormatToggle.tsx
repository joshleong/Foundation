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

/** Aa remembers a person's preference across grid notes and tables. On a table
 * without a range the first press picks a target, even if Aa was already on. */
export function FormatToggle({ onOpen, hasTarget = true, ...data }: { onOpen?: (button: HTMLElement) => void; hasTarget?: boolean } & { [k: `data-${string}`]: string | boolean | undefined }) {
  const open = useFormatBarOpen() && hasTarget;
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
