/**
 * A note a line fills with one short answer is a reading, not a page (2026-12-24, Josh: "we don't render the flow of
 * information in a beautiful way between the primitives"): “2”, “104.4 s”, “86.2 %”, “OK”. It is drawn as a figure the size of its
 * card. Longer words, or a note nothing is wired into, are a page as before. Pure, so the size is tested.
 */

/** the longest answer drawn as a figure */
const READING_MAX = 14;

/** the note's one short answer, or null: a number with its unit, or a word or two on one line, with no markdown of its own */
export function readingOf(text: string): string | null {
  const t = text.trim();
  if (!t || t.length > READING_MAX || /[\n#*_`>|[\]]/.test(t)) return null;
  return /^[-−+≈~<>]?\s?[$€£¥₹]?\s?\d[\d.,\s]*(?:\s?[\p{L}%°/²³]{1,8})?$/u.test(t) || /^(?:yes|no|ok|true|false|pass|fail|passed|failed|on|off|open|closed|done)$/i.test(t) ? t : null;
}

/** its type size: as large as the card has room for, between a heading and a headline */
export function readingPx(text: string, w: number, h: number): number {
  const across = (w - 40) / Math.max(1, text.trim().length * 0.6);
  return Math.floor(Math.min(72, Math.max(24, Math.min(across, (h - 24) * 0.62))));
}
