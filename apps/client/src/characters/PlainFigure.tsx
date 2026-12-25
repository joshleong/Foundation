/** The one head and shoulders, for the people (panels/Together.tsx) and for a figure nobody has filled in: shoulders a
 * head and a half wide and sloping from the neck, a grown person's build. */
export const BODY = "M4 900V96C4 73 20 67 39 63.5 42 63 43 61 43 57H57C57 61 58 63 61 63.5 80 67 96 73 96 96V900Z";
export const HEAD = { x: 31, y: 10, width: 38, height: 49, rx: 18.5 };

/** a figure nobody has filled in: for when there's no character to trace, or it is still on its way */
export function PlainFigure({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 150" aria-hidden>
      <circle cx="68.5" cy="37" r="4.6" />
      <rect {...HEAD} />
      <path d={BODY} />
    </svg>
  );
}
