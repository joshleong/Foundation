/**
 * Where the caret goes when the words round it are drawn anew (components/RichText.tsx). What changed is what lies
 * between the longest start and the longest end that the words before and after share.
 */

/** how many characters the two share at the start, and at the end */
function shared(before: string, after: string): [number, number] {
  const max = Math.min(before.length, after.length);
  let p = 0;
  while (p < max && before.charCodeAt(p) === after.charCodeAt(p)) p++;
  let s = 0;
  while (s < max - p && before.charCodeAt(before.length - 1 - s) === after.charCodeAt(after.length - 1 - s)) s++;
  return [p, s];
}

/** someone else wrote: characters before the caret push it along, characters after it leave it be */
export function mapCaret(at: number, before: string, after: string): number {
  const [p, s] = shared(before, after);
  if (at <= p) return at;
  if (at >= before.length - s) return at + (after.length - before.length);
  return Math.min(after.length - s, Math.max(p, at));
}

/** a step back or forward in your own words: the end of what it changed */
export const changeEnd = (before: string, after: string): number => after.length - shared(before, after)[1];

/**
 * The spaces typed just before the caret that the note's markdown doesn't hold yet: at the end of a line it keeps none
 * until a letter follows. `held` is what the surface says, `kept` what the markdown drawn afresh would say.
 */
export function looseSpaces(at: number, held: string, kept: string): string {
  const n = held.length - kept.length;
  if (n <= 0 || n > at) return "";
  const loose = held.slice(at - n, at);
  return !loose.trim() && held.slice(0, at - n) + held.slice(at) === kept ? loose : "";
}
