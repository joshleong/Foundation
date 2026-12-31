/** Stable hue numbers connect huddle looks, the avatar editor and saved portraits. */
export const colours = [
  { name: "Blue", tone: "var(--color-chat-blue)" },
  { name: "Orange", tone: "var(--color-chat-orange)" },
  { name: "Green", tone: "var(--color-chat-green)" },
  { name: "Yellow", tone: "var(--color-chat-yellow)" },
  { name: "Pink", tone: "var(--color-chat-pink)" },
  { name: "Red", tone: "var(--color-chat-red)" },
  { name: "Sky", tone: "var(--color-chat-sky)" },
  { name: "Lime", tone: "var(--color-chat-lime)" },
] as const;
/** the three primaries, then what lies between them */
export const swatchOrder = [5, 3, 0, 1, 2, 6, 4, 7] as const;
export const coat = (n: number) => colours[n].tone;
/** eyes, mouths and hair: black on every coat */
export const INK = "var(--color-chat-ink)";
