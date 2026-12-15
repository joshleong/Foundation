/**
 * A rule's hazard as a 16 px line icon (2026-12-12, Josh: "apply appropriate icons for the UL rules such as flame
 * ratings and electricity"). Drawn like the bar's tools (16 px, 1.3 stroke, round ends, `currentColor`), so it takes
 * the card's ink in day and night. `null` (nothing says a hazard) is a seal with a check: a rule, of no kind.
 */

import type { CheckHazard } from "@foundation/protocol";

const PATHS: Record<CheckHazard | "rule", string[]> = {
  // a flame with a flame inside it
  fire: ["M8 14.5c-2.7 0-4.6-1.9-4.6-4.4 0-2.7 2.3-4 2.8-7.6 1.7 1.1 2.6 2.8 2.6 4.1.7-.5 1.1-1.4 1.2-2.3 1.8 1.4 3.1 3.3 3.1 5.6 0 2.6-2.1 4.6-5.1 4.6z", "M8 14.5c-1.2 0-2-.8-2-1.9 0-1.3 1-1.8 2-3.2 1 1.4 2 1.9 2 3.2 0 1.1-.8 1.9-2 1.9z"],
  // a bolt
  shock: ["M9.2 1.5 3.6 9h4.2l-1 5.5L12.4 7H8.2z"],
  // a thermometer
  heat: ["M6.5 9.6V3.2a1.5 1.5 0 0 1 3 0v6.4a3 3 0 1 1-3 0z", "M8 11.2V6.5", "M11.5 4h1.5M11.5 6.5h1.5"],
  // a snowflake
  refrigerant: ["M8 1.5v13", "M2.4 4.75l11.2 6.5", "M2.4 11.25l11.2-6.5", "M6.3 2.7 8 4.2l1.7-1.5", "M6.3 13.3 8 11.8l1.7 1.5"],
  // a gear
  mechanical: ["M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M3.6 12.4 5 11M11 5l1.4-1.4", "M8 4.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 1 0 0-6.8z", "M8 6.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 1 0 0-2.4z"],
  // a shield
  enclosure: ["M8 1.5 13.5 3.6v4c0 3.3-2.3 5.8-5.5 6.9-3.2-1.1-5.5-3.6-5.5-6.9v-4z", "M5.8 8.1l1.5 1.5 3-3.2"],
  // a tag
  marking: ["M2.5 2.5h5.2l6 6-5.2 5.2-6-6z", "M5.4 4.4a1 1 0 1 0 0 2 1 1 0 1 0 0-2z"],
  // waves
  emc: ["M2 6.2c2-2 4-2 6 0s4 2 6 0", "M2 9.8c2-2 4-2 6 0s4 2 6 0", "M2 13.2c2-2 4-2 6 0s4 2 6 0"],
  // layers
  material: ["M8 1.8 14 5 8 8.2 2 5z", "M2 8l6 3.2L14 8", "M2 11l6 3.2 6-3.2"],
  // a page with lines
  documents: ["M4 1.5h5.4l3 3v10H4z", "M9.4 1.5v3h3", "M6 8h4.4M6 10.5h4.4"],
  // a seal with a check
  rule: ["M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13z", "M5.4 8.2l1.8 1.8 3.4-3.7"],
};

export function HazardIcon({ hazard, size = 16, className = "" }: { hazard: CheckHazard | null; size?: number; className?: string }) {
  return (
    <svg className={`hazard-icon ${className}`} data-hazard={hazard ?? "rule"} width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[hazard ?? "rule"].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
