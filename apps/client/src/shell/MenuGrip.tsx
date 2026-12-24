import { springs } from "@foundation/ui";

/**
 * What the side menu's rows share for being moved by hand (2026-12-15): the spring a row settles into its new place on.
 * A row is picked up by itself; no grip is drawn (2026-12-21, Josh: "we don't need to visualize the grab handler").
 */
/** a spring for a row settling into its new place (springs.drag: quick, no wobble) */
export const settleSpring = { type: "spring", ...springs.drag } as const;
