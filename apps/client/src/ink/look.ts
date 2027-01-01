/**
 * How writing is drawn at a size (2026-12-24, Josh: "the individual primitives should have a much smoother
 * transition"). One number decides it, the type's size on the screen in px, and every value here is a continuous
 * function of it: letters thin out into the shape of each word, the words of a line close up into one stroke, and the
 * stroke thins. Nothing switches, so a zoom never shows a change of look, only a change of size.
 */

export interface InkLook {
  /** the letters, 1 to 0 */
  words: number;
  /** the strokes under them, 0 to 1 */
  strokes: number;
  /** a stroke's height, in ems */
  height: number;
  /** how much of the space between two words is left open, 1 to 0 */
  gaps: number;
}

/** type this size on screen or larger is all letters; under WORDS_GONE there are none. Both are under what can be read:
 *  a stroke through letters that still read looks crossed out */
export const WORDS_WHOLE = 4.9;
export const WORDS_GONE = 2.7;
/** the words of a line stand apart at GAPS_WHOLE, and are one stroke at GAPS_GONE */
const GAPS_WHOLE = 3.8;
const GAPS_GONE = 1.6;
/** a card draws itself from its page (the DOM) above this much of its own size, and from here under it */
export const HAND_OVER = 0.62;
export const HAND_BACK = 0.66;

export const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** a dense screen holds the same letters with more dots each, so they still read a step smaller there (2026-12-31, Josh:
 *  "you should be able to see more of the text at a higher zoom level") */
export const readsAs = (px: number, device: number): number => px * Math.sqrt(Math.min(2, Math.max(1, device)));

export function inkLook(px: number): InkLook {
  const words = smooth(WORDS_GONE, WORDS_WHOLE, px);
  return { words, strokes: 1 - words, height: 0.36 + 0.18 * smooth(1.5, WORDS_WHOLE, px), gaps: smooth(GAPS_GONE, GAPS_WHOLE, px) };
}

/** drawn from here, or from the page: with the gap that keeps a zoom resting there from flickering */
export const drawnAsInk = (scale: number, was: boolean): boolean => scale < (was ? HAND_BACK : HAND_OVER);

/**
 * A stroke thinner than a device pixel is drawn a pixel thick and that much fainter: it keeps its weight on the page
 * instead of breaking up as it lands between pixels.
 */
export function stroke(height: number, device: number): { height: number; alpha: number } {
  const px = height * device;
  return px >= 1 ? { height, alpha: 1 } : { height: 1 / device, alpha: Math.max(0.25, px) };
}
