/**
 * The name a new card or section starts with: "Note 3" when the grid's highest is "Note 2", whoever made it and
 * whenever. Counting in the window gave a second "Note 1" after every reload.
 */
export function nextName(word: string, there: Iterable<{ name: string }>, from = 1): string {
  let high = from - 1;
  for (const { name } of there) {
    const n = name.startsWith(`${word} `) ? name.slice(word.length + 1) : "";
    if (/^\d{1,6}$/.test(n)) high = Math.max(high, Number(n));
  }
  return `${word} ${high + 1}`;
}
