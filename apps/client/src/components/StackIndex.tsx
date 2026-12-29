import "./stack-index.css";

/**
 * Which one of a pile is on top, and of how many (2026-12-28, Josh: "a 1/2 more fraction like type contained into a
 * square instead of written out"): a small sheet with the number over a slanted bar, over the count. The same mark on a
 * pile of notes and a pile of pictures; its button turns the pile, and the number above rolls to the next.
 */
export function StackIndex({ at, total }: { /** from 0 */ at: number; total: number }) {
  return (
    <span className="stack-index" data-wide={total > 9 || undefined} aria-hidden>
      <b key={at}>{at + 1}</b>
      <i>{total}</i>
    </span>
  );
}
