/** How the grid's two wire layers are played (flowPlayer.ts): one answer, so every line on the grid moves alike. */

import { FAR_ZOOM, camera } from "../state/camera";
import type { FlowLayer } from "./flowPlayer";
import type { Score } from "./flowScore";

/** a line further along a picked card's chain sets off as the light of the one before it lands (DESIGN §5.1 rule 7c), and
 *  the whole chain comes round together */
const CHAIN_LATE_S = 1.1;
const CHAIN_S = 4.8;

export function pipeFlow(score: (line: SVGGElement) => Score): FlowLayer {
  let was = "";
  return {
    awake: ".pipe.is-sending, .pipe.is-live:is(.is-hover, .is-selected, .is-picked, [data-over], [data-chain])",
    path: ".pipe-body > .pipe-wire",
    score,
    scale: () => Math.min(2.4, Math.max(1, 0.8 / camera.scale)),
    phase: (line) => -CHAIN_LATE_S * Math.max(0, Number(line.dataset.chain ?? 1) - 1),
    every: (line) => (line.ownerSVGElement?.querySelector(".pipe[data-chain]") ? CHAIN_S : undefined),
    // as the older line did: no repaint while the camera moves, or while each card is only a few pixels
    resting: () => {
      const now = `${camera.x},${camera.y},${camera.scale}`;
      const moved = now !== was;
      was = now;
      return moved || camera.scale < FAR_ZOOM;
    },
  };
}
