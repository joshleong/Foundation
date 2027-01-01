/** Finding words in a note as it is drawn: ranges over its text, whatever marks the words wear (notes/NoteFind.tsx). */

/** sent to a note's surface before and after a change that is one step of its own to undo */
export const OWN_STEP = "note-own-step";

const BLOCK = "p, li, h1, h2, h3, h4, h5, h6, pre, blockquote, td, th, .md-page, .md-embed";

/** where `want` stands in `root`, in reading order; never across two blocks */
export function findIn(root: HTMLElement, want: string): Range[] {
  const key = want.toLowerCase();
  if (!key) return [];
  const runs: Array<{ el: Element; nodes: Text[] }> = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    const el = t.parentElement?.closest(BLOCK) ?? root;
    if (runs.at(-1)?.el === el) runs.at(-1)!.nodes.push(t);
    else runs.push({ el, nodes: [t] });
  }
  const out: Range[] = [];
  for (const { nodes } of runs) {
    // a letter whose small form is longer (İ) would move every place after it: such a run is read as it is
    const said = nodes.map((n) => n.data.replace(/\u00a0/g, " ")).join("");
    const low = said.toLowerCase();
    const text = low.length === said.length ? low : said;
    for (let at = text.indexOf(key); at >= 0; at = text.indexOf(key, at + key.length)) {
      const r = document.createRange();
      let from = 0;
      let begun = false;
      for (const n of nodes) {
        const to = from + n.length;
        if (!begun && at < to) (r.setStart(n, at - from), (begun = true));
        if (begun && at + key.length <= to) {
          r.setEnd(n, at + key.length - from);
          break;
        }
        from = to;
      }
      out.push(r);
    }
  }
  return out;
}

/** a page line's name and a link card's address are not the note's own words to change */
export const mayReplace = (r: Range) => !(r.startContainer.parentElement?.closest('[contenteditable="false"]') || r.endContainer.parentElement?.closest('[contenteditable="false"]'));

/** the hits lit in the page without touching its markup; where the engine can't, only the one gone to is seen (it is selected) */
export function light(hits: Range[], now: Range | null) {
  const all = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const Made = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!all || !Made) return;
  all.delete("note-find");
  all.delete("note-find-now");
  const rest = hits.filter((h) => h !== now);
  if (rest.length) all.set("note-find", new Made(...rest));
  if (now) all.set("note-find-now", new Made(now));
}
