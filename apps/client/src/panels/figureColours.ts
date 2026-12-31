/** Stable hue numbers connect huddle looks, the avatar editor and saved portraits. */
export const colours = [
  { name: "Ocean", tone: "ocean", lightInk: true },
  { name: "Gold", tone: "gold", lightInk: false },
  { name: "Blue", tone: "blue", lightInk: true },
  { name: "Sunflower", tone: "yellow", lightInk: false },
  { name: "Navy", tone: "navy", lightInk: true },
  { name: "Cobalt", tone: "cobalt", lightInk: true },
  { name: "Sky", tone: "sky", lightInk: false },
  { name: "Butter", tone: "butter", lightInk: false },
] as const;
export const swatchOrder = [4, 5, 0, 2, 6, 1, 3, 7] as const;
export const coat = (n: number) => "var(--color-chat-" + colours[n].tone + ")";
export const expression = (n: number) => colours[n].lightInk ? "var(--color-chat-paper)" : "var(--color-chat-navy)";
