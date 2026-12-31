import type { ReactNode } from "react";

/** The one head and shoulders, for the people (panels/Together.tsx) and for a figure nobody has filled in: shoulders a
 * head and a half wide and sloping from the neck, a grown person's build. */
export const BODY = "M4 900V96C4 73 20 67 39 63.5 42 63 43 61 43 57H57C57 61 58 63 61 63.5 80 67 96 73 96 96V900Z";
export const HEAD = { x: 31, y: 10, width: 38, height: 49, rx: 18.5 };

/** hair in the one ink, and where the light catches it */
export const HAIR: { ink: ReactNode; gloss: string }[] = [
  { ink: <path d="M29.5 34C26 1 74 1 70.5 34 62 22 38 22 29.5 34Z" />, gloss: "M37 17Q42 12 49 11" },
  { ink: <><circle cx="33" cy="28" r="6.6" /><circle cx="36.5" cy="20" r="8.6" /><circle cx="48" cy="14" r="10" /><circle cx="59.5" cy="17" r="9" /><circle cx="67" cy="26" r="6.8" /></>, gloss: "M42 11Q46 7.5 51 8" },
  { ink: <><circle cx="50" cy="6" r="7" /><path d="M29.5 34C26 3 74 3 70.5 34 62 24 38 24 29.5 34Z" /></>, gloss: "M37 18Q42 13 49 12" },
  { ink: <path d="M41 14Q45 3 57 6 51 8 53 11 60 7 63 12 55 13 55 18 48 13 41 14Z" />, gloss: "M46 9.5Q48.5 7.5 51 7.5" },
  { ink: <path d="M29.5 35C22 2 62-3 70.5 23 58 18 44 20 35 32Q31.5 30.5 29.5 35Z" />, gloss: "M37 16Q43 9 52 9" },
];

export const EYES = "M43.5 35V41M56.5 35V41";
export const SMILE = "M45.5 48.5Q50 51 54.5 48.5";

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
