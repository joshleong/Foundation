export const positions = {
  "bottom-right": "Bottom right",
  "bottom-left": "Bottom left",
  "top-right": "Top right",
  "top-left": "Top left",
  beside: "Side by side",
};
export type Position = keyof typeof positions;

export const insetSizes = { Small: 0.2, Medium: 0.3, Large: 0.42 };
export type InsetSize = keyof typeof insetSizes;

/** Preserve both aspect ratios and every screen pixel under an inset. In a split,
 * give the sources a common height and trim the canvas to fit both edges. */
export function videoLayout(width: number, height: number, cameraWidth: number, cameraHeight: number, position: Position, size: InsetSize = "Medium") {
  if (position === "beside") {
    const left = width / height;
    const right = cameraWidth / cameraHeight;
    // Stay within a 4K encoder envelope. Round the two panels separately for WebM.
    const even = (v: number) => Math.max(2, Math.floor(v / 2) * 2);
    const h = even(Math.min(height, 2160, 3840 / (left + right)));
    const screen = { x: 0, y: 0, w: even(h * left), h };
    const camera = { x: screen.w, y: 0, w: even(h * right), h };
    return { width: screen.w + camera.w, height: h, screen, camera };
  }
  const gap = Math.min(width, height) * 0.025;
  const k = insetSizes[size] * Math.min(width / cameraWidth, height * 1.2 / cameraHeight);
  const w = cameraWidth * k, h = cameraHeight * k;
  return {
    width, height,
    screen: { x: 0, y: 0, w: width, h: height },
    camera: { x: position.endsWith("right") ? width - gap - w : gap, y: position.startsWith("top") ? gap : height - gap - h, w, h },
  };
}
