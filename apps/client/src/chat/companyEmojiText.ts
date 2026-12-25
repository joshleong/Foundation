/**
 * `:name:` in words, as the company's own emoji (chat/companyEmoji.ts): the pure part. A name counts only where it stands
 * by itself, so `10:30:15`, a URL and `a:b:c` are left alone, and only when it is one: anything else stays as typed.
 */

import { companyEmojiSrc, type CompanyEmoji } from "@foundation/protocol";

export const NAMED = /(?<![\w/]):([a-z0-9][a-z0-9_+-]{1,31}):(?!\w)/g;

const asPicture = (e: CompanyEmoji) => {
  // the name and the id are the server's, of letters, numbers and _+- only; one that moves holds still for a reader who asks for that
  const img = `<img class="chat-own-emoji" src="${companyEmojiSrc(e.id)}" alt=":${e.name}:" data-tip=":${e.name}:" draggable="false">`;
  return e.animated ? `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${companyEmojiSrc(e.id, true)}">${img}</picture>` : img;
};

/** in rendered markdown (HTML, already escaped): outside tags and outside code */
export function drawCompanyEmoji(html: string, known: ReadonlyMap<string, CompanyEmoji>): string {
  if (!known.size || !html.includes(":")) return html;
  let inCode = 0;
  return html
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (part.startsWith("<")) {
        if (/^<(code|pre)\b/i.test(part)) inCode++;
        else if (/^<\/(code|pre)>/i.test(part)) inCode = Math.max(0, inCode - 1);
        return part;
      }
      return inCode ? part : part.replace(NAMED, (as, name: string) => (known.has(name) ? asPicture(known.get(name)!) : as));
    })
    .join("");
}

/** the company's own that a query asks for: a name's start, then a word in one, then any part of one */
export function searchCompanyEmoji(query: string, list: CompanyEmoji[], limit = 24): CompanyEmoji[] {
  const q = query.toLowerCase().trim().replace(/^:|:$/g, "").replace(/\s+/g, "_");
  const fit = (n: string) => (n === q ? 4 : n.startsWith(q) ? 3 : n.split(/[_-]/).some((w) => w.startsWith(q)) ? 2 : q.length > 2 && n.includes(q) ? 1 : 0);
  return list
    .map((e) => ({ e, s: q ? fit(e.name) : 0 }))
    .filter((x) => x.s)
    .sort((a, b) => b.s - a.s || a.e.name.length - b.e.name.length || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((x) => x.e);
}
