import { springs } from "@foundation/ui";

/**
 * What the side menu's rows share for being moved by hand (2026-12-15, Josh: "I also don't see the left panel all
 * grids section as movable"): a grip in the row's left gutter, and the spring a row settles into its new place on.
 */

/** a row's handle: six dots in its left gutter, shown under the pointer, saying it can be picked up and moved */
export function Grip({ shown }: { shown?: boolean } = {}) {
  return (
    <svg className={`menu-grip${shown ? " is-shown" : ""}`} width="6" height="12" viewBox="0 0 6 12" fill="currentColor" aria-hidden data-menu-grip>
      <circle cx="1.5" cy="2" r="1" />
      <circle cx="4.5" cy="2" r="1" />
      <circle cx="1.5" cy="6" r="1" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="1.5" cy="10" r="1" />
      <circle cx="4.5" cy="10" r="1" />
    </svg>
  );
}
/** a spring for a row settling into its new place (springs.drag: quick, no wobble) */
export const settleSpring = { type: "spring", ...springs.drag } as const;
