/** The drawing editor's icons, one set in one line: a 16 grid, 1.25 thick, round ends, in the ink of what they sit on. */
import type { VectorNode } from "@foundation/protocol";

export const ICONS = {
  // kinds of shape
  rect: "M3 4h10v8H3z",
  ellipse: "M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3z",
  text: "M3.5 4.5v-1h9v1M8 3.5v9M6.5 12.5h3",
  frame: "M5 2v12M11 2v12M2 5h12M2 11h12",
  image: "M2.5 3.5h11v9h-11zM2.5 11l3.5-3.5 3 3 2-2 2.5 2.5M10.5 6h.01",
  group: "M2.5 4.5v-2h2M11.5 2.5h2v2M13.5 11.5v2h-2M4.5 13.5h-2v-2M5 5h4v4H5zM11 7v4H7",
  path: "M3 12.5C3 6 13 10 13 3.5M3 12.5h.01M13 3.5h.01",
  shapes: "M2.5 2.5h7v7h-7zM11.5 6.5h2v7h-7v-2",
  sheet: "M4 2.5h5.5L12 5v8.5H4zM9.5 2.5V5H12",
  paint: "M10.5 2.5 13.5 5.5 8.5 10.5 5.5 7.5zM5.5 7.5C3.5 8 4 11 2 12.5c2.5 1.5 6.5.5 6.5-2",
  // place
  alignLeft: "M2.5 2v12M5 4h8v3H5zM5 9h5v3H5z",
  alignCentre: "M8 2v2M8 7v2M8 12v2M3.5 4h9v3h-9zM5.5 9h5v3h-5z",
  alignRight: "M13.5 2v12M3 4h8v3H3zM6 9h5v3H6z",
  alignTop: "M2 2.5h12M4 5v8h3V5zM9 5v5h3V5z",
  alignMiddle: "M2 8h2M7 8h2M12 8h2M4 3.5v9h3v-9zM9 5.5v5h3v-5z",
  alignBottom: "M2 13.5h12M4 3v8h3V3zM9 6v5h3V6z",
  front: "M6 6h7.5v7.5H6zM4 10H2.5V2.5H10V4",
  back: "M2.5 2.5H10V10H2.5zM12 6h1.5v7.5H6V12",
  flipAcross: "M8 2v12M6 4v8H2zM10 4v8h4z",
  flipDown: "M2 8h12M4 6h8V2zM4 10h8v4z",
  quarter: "M3 7h6.5v6.5H3zM6 3.5h3a4 4 0 0 1 4 4V9M11.3 7.3 13 9l1.7-1.7",
  angle: "M3 12.5h10M3 12.5 10 4M8 12.5a5.4 5.4 0 0 0-1.6-3.8",
  // size and look
  ratio: "M6.5 9.5l3-3M7 5l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L10.7 8.7M9 11l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.3",
  corner: "M3 13V7a4 4 0 0 1 4-4h6",
  corners: "M2.5 6V5A2.5 2.5 0 0 1 5 2.5h1M10 2.5h1A2.5 2.5 0 0 1 13.5 5v1M13.5 10v1a2.5 2.5 0 0 1-2.5 2.5h-1M6 13.5H5A2.5 2.5 0 0 1 2.5 11v-1",
  blend: "M6 2.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4zM10 4.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4z",
  laser: "M8 1.5v7M5.5 1.5h5M8 11.2v.01M4.8 9.2 3.4 7.8M11.2 9.2l1.4-1.4M2.5 13.5h3.2M10.3 13.5h3.2",
  shadow: "M2.5 2.5h8v8h-8zM12.5 5.5h1v8h-8v-1",
  blur: "M8 2c2.5 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1.5-4 4-7z",
  // words
  autoWidth: "M2 4v8M14 4v8M4.5 8h7M6.3 6.2 4.5 8l1.8 1.8M9.7 6.2 11.5 8 9.7 9.8",
  autoHeight: "M2.5 4h6M2.5 8h6M2.5 12h4M12 3.5v9M10.2 5.3 12 3.5l1.8 1.8M10.2 10.7 12 12.5l1.8-1.8",
  fixedBox: "M2.5 3.5h11v9h-11zM5 6.5h6M5 9.5h4",
  textLeft: "M2.5 4h11M2.5 8h7M2.5 12h9",
  textCentre: "M2.5 4h11M4.5 8h7M3.5 12h9",
  textRight: "M2.5 4h11M6.5 8h7M4.5 12h9",
  textTop: "M3 2.5h10M8 13V6M5.5 8.5 8 6l2.5 2.5",
  textMiddle: "M3 8h10M8 1.5v4M6 3.8 8 5.6l2-1.8M8 14.5v-4M6 12.2l2-1.8 2 1.8",
  textBottom: "M3 13.5h10M8 3v7M5.5 7.5 8 10l2.5-2.5",
  bold: "M4.7 3h3.8a2.4 2.4 0 0 1 0 4.9H4.7zM4.7 7.9h4.4a2.55 2.55 0 0 1 0 5.1H4.7z",
  italic: "M6.5 3h5M4.5 13h5M9.2 3 6.8 13",
  underline: "M4.5 2.5v5a3.5 3.5 0 0 0 7 0v-5M3.5 13.5h9",
  strike: "M2.5 8h11M11 5.2C10.6 3.8 9.5 3 8 3 6.2 3 5 3.9 5 5.3c0 .8.4 1.5 1.2 2M5 10.8C5.4 12.2 6.5 13 8 13c1.8 0 3-.9 3-2.3 0-.6-.2-1-.5-1.4",
  // a line
  lineInside: "M11 2v12M5 4h6v8H5z",
  lineCentre: "M8 2v12M5 4h6v8H5z",
  lineOutside: "M5 2v12M5 4h6v8H5z",
  endFlat: "M2.5 5H9v6H2.5M2.5 8H9",
  endRound: "M2.5 5H9a3 3 0 0 1 0 6H2.5M2.5 8H9",
  endSquare: "M2.5 5H12v6H2.5M2.5 8H9",
  joinSharp: "M3 13V3h10M7 13V7h6",
  joinRound: "M3 13V7a4 4 0 0 1 4-4h6M7 13V7h6",
  joinCut: "M3 13V7l4-4h6M7 13V7h6",
  // paints
  solid: "M3 3h10v10H3z",
  linear: "M3 3h10v10H3zM5.5 3v10M7.5 3v10M9.5 3v10",
  radial: "M3 3h10v10H3zM8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  dropper: "M9 4.5 11.5 7M10.6 2.9a1.75 1.75 0 0 1 2.5 2.5L11.5 7 9 4.5zM9.5 5 4 10.5 3 13l2.5-1L11 6.5",
  swap: "M3 5.5h9M10 3.5l2 2-2 2M13 10.5H4M6 8.5l-2 2 2 2",
  // acts
  plus: "M8 3v10M3 8h10",
  minus: "M3 8h10",
  close: "M4 4l8 8M12 4l-8 8",
  down: "M4.5 6.5 8 10l3.5-3.5",
  right: "M6.5 4.5 10 8l-3.5 3.5",
  check: "M3.5 8.5 6.5 11.5 12.5 4.5",
  more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
  search: "M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.3 10.3 13.5 13.5",
  edit: "M3 13l.7-2.8L11 3l2 2-7.2 7.3zM9.5 4.5l2 2",
  save: "M8 2.5V10M5 7l3 3 3-3M3 13h10",
  again: "M12.8 6.5A5 5 0 1 0 13 9M13 3v3.5H9.5",
  newPaint: "M8.5 3.5 11.5 6.5 7.5 10.5 4.5 7.5zM4.5 7.5C3 8 3.3 10.3 1.8 11.5c2 1 5 .5 5.7-1M12.5 9.5v4M10.5 11.5h4",
  // an area, and what an ask does
  lasso: "M8 3C4.7 3 2.5 4.6 2.5 6.6S4.7 10 8 10s5.5-1.4 5.5-3.4S11.3 3 8 3zM5 9.5c-1.5.6-1.5 2.4 0 2.4s1.3 1.6-.5 1.6",
  marquee: "M2.5 5V2.5H5M7 2.5h2M11 2.5h2.5V5M13.5 7v2M13.5 11v2.5H11M9 13.5H7M5 13.5H2.5V11M2.5 9V7",
  lift: "M3 9.5v4h10v-4M8 10.5V2.5M5 5.5l3-3 3 3",
  wipe: "M5.5 13h7.5M9.5 3 13 6.5 7.5 12H5L2.8 9.7zM6 6.5 9.5 10",
  cutout: "M8 2.5a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6zM3.5 13.5c0-2.8 1.9-4.6 4.5-4.6s4.5 1.8 4.5 4.6M2.5 2.5h.01M13.5 2.5h.01M2.5 6h.01M13.5 6h.01",
  layers: "M8 2.5 13.5 5.5 8 8.5 2.5 5.5zM2.5 8 8 11l5.5-3M2.5 10.5l5.5 3 5.5-3",
  enlarge: "M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9",
  warn: "M8 2.5 14 13H2zM8 6.5v3M8 11.3h.01",
  lock: "M4.5 7.5h7v5h-7zM6 7.5V5.5a2 2 0 0 1 4 0v2",
  unlock: "M4.5 7.5h7v5h-7zM6 7.5V5a2 2 0 0 1 3.8-.8",
  eye: "M2.5 8S4.5 4.5 8 4.5 13.5 8 13.5 8 11.5 11.5 8 11.5 2.5 8 2.5 8zM8 6.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z",
  eyeOff: "M2.5 8S4.5 4.5 8 4.5 13.5 8 13.5 8 11.5 11.5 8 11.5 2.5 8 2.5 8zM3 13 13 3",
} as const;
export type IconName = keyof typeof ICONS;
/** heavier where the thing itself is: bold, and dots */
const WEIGHT: Partial<Record<IconName, number>> = { bold: 1.9, more: 2 };

export function Icon({ of }: { of: IconName }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={WEIGHT[of] ?? 1.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-icon={of}>
      <path d={ICONS[of]} />
    </svg>
  );
}

export const KIND: Record<VectorNode["type"], { icon: IconName; name: string }> = {
  frame: { icon: "frame", name: "Frame" },
  group: { icon: "group", name: "Group" },
  rect: { icon: "rect", name: "Rectangle" },
  ellipse: { icon: "ellipse", name: "Ellipse" },
  path: { icon: "path", name: "Path" },
  text: { icon: "text", name: "Text" },
  image: { icon: "image", name: "Picture" },
  paint: { icon: "paint", name: "Paint" },
  // what paint is made of: never listed by itself
  stroke: { icon: "paint", name: "Stroke" },
};
export const nameOf = (n: VectorNode) => n.name || (n.text ? n.text.chars.trim().split("\n")[0]!.slice(0, 60) : "") || KIND[n.type].name;
