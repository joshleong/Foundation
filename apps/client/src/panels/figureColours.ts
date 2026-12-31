/** Stable hue numbers connect huddle looks, the avatar editor and saved portraits. */
export const colours = [
  { name: "Ocean", tone: "var(--color-chat-ocean)", lightInk: true },
  { name: "Gold", tone: "var(--color-chat-gold)", lightInk: false },
  { name: "Blue", tone: "var(--color-chat-blue)", lightInk: true },
  { name: "Sunflower", tone: "var(--color-chat-yellow)", lightInk: false },
  { name: "Navy", tone: "var(--color-chat-navy)", lightInk: true },
  { name: "Cobalt", tone: "var(--color-chat-cobalt)", lightInk: true },
  { name: "Sky", tone: "var(--color-chat-sky)", lightInk: false },
  { name: "Butter", tone: "var(--color-chat-butter)", lightInk: false },
] as const;
export const swatchOrder = [4, 5, 0, 2, 6, 1, 3, 7] as const;
export const coat = (n: number) => colours[n].tone;
export const expression = (n: number) => colours[n].lightInk ? "var(--color-chat-paper)" : "var(--color-chat-navy)";
