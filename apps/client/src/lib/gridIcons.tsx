/** A line icon at the shell's weight: 1.3 px at 16, whatever size it is drawn at (paths: gridIconPaths.ts). */
import { ICON_PATHS, type IconName } from "./gridIconPaths";
import type { Tint } from "./gridMarksLogic";

export function LineIcon({ name, size = 16, tint }: { name: IconName; size?: number; tint?: Tint }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.95} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-icon={name} data-tint={tint}>
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
