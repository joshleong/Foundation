/** What a note's markdown says of itself: its headings in order, its words, its to-dos (notes/NotePanel.tsx). */

export interface Heading {
  level: 1 | 2 | 3;
  text: string;
  /** which heading of the note it is, counted from 0: the same place among the page's h1, h2 and h3 */
  at: number;
}

export interface NoteCounts {
  words: number;
  /** at 220 words a minute, never under one for a note that says something */
  minutes: number;
  todos: number;
  done: number;
}

const FENCE = /^\s*```/;
/** a line's words without the marks that make them bold, linked or a picture */
export const plainWords = (s: string) =>
  s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\*\*|__|~~|==|`/g, "")
    .replace(/(^|[^\p{L}\p{N}])[*_]([^*_]+)[*_](?=[^\p{L}\p{N}]|$)/gu, "$1$2")
    .trim();

export function outlineOf(md: string): Heading[] {
  const out: Heading[] = [];
  let code = false;
  for (const line of md.split(/\r?\n/)) {
    if (FENCE.test(line)) code = !code;
    const m = !code && /^(#{1,3})\s+(.*)$/.exec(line.trim());
    if (m) out.push({ level: m[1].length as 1 | 2 | 3, text: plainWords(m[2]), at: out.length });
  }
  return out;
}

export function countsOf(md: string): NoteCounts {
  let words = 0;
  let todos = 0;
  let done = 0;
  let code = false;
  for (const raw of md.split(/\r?\n/)) {
    if (FENCE.test(raw)) {
      code = !code;
      continue;
    }
    let line = raw.trim();
    if (!code) {
      const box = /^[-*]\s+\[( |x|X)\]\s?/.exec(line);
      if (box) {
        todos++;
        if (box[1] !== " ") done++;
        line = line.slice(box[0].length);
      }
      if (/^\|(\s*:?-+:?\s*\|)+$/.test(line)) continue;
      line = plainWords(line.replace(/^(?:#{1,6}|>\s?(?:\[![A-Z]+\])?|[-*]|\d+[.)])\s*/i, ""));
    }
    words += line.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,:/@%-]*/gu)?.length ?? 0;
  }
  return { words, minutes: words ? Math.max(1, Math.round(words / 220)) : 0, todos, done };
}

/** what a note with nothing in it can begin as */
export const STARTS: Array<{ id: string; name: string; md: string }> = [
  { id: "meeting", name: "Meeting", md: "## Who was there\n\n## What we said\n\n## What we decided\n\n## To do\n\n- [ ] " },
  { id: "plan", name: "Plan", md: "## What it is for\n\n## Steps\n\n- [ ] \n\n## What could go wrong\n\n## Done when" },
  { id: "decision", name: "Decision", md: "## The question\n\n## Choices\n\n| Choice | For | Against |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n\n## What we chose, and why" },
  { id: "checklist", name: "Checklist", md: "- [ ] " },
];
