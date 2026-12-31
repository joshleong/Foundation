/** A town's colours, from the tokens (packages/ui/src/tokens.css, --town-*), as the light in studio.ts reads them. */
import { Color } from "three";
import type { TownLook } from "./studio";

const NAMES = ["paper", "stone", "metal", "frame", "dark", "leaf", "bark", "person", "glass", "lamp"] as const;
const NUMBERS = ["sun", "lit", "shade"] as const;
/** as the room says them now; a name with no token is a plain grey, so a picture is never lost for a colour */
export function readTownLook(light: "day" | "night"): TownLook {
  const css = getComputedStyle(document.documentElement);
  const of = (n: string) => css.getPropertyValue(`--town-${light}-${n}`).trim();
  const out: Record<string, unknown> = {};
  for (const n of NAMES) out[n] = new Color(of(n) || "gray");
  for (const n of NUMBERS) out[n] = Number(of(n)) || 0;
  return out as unknown as TownLook;
}
