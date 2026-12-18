/** Speak structured answers as short phrases. Keep the raw reply for the editable table. */
export function spokenRows(text: string) {
  if (!/^\s*(?:[-*]\s+\[[ xX]\]|\|.+\|)/m.test(text)) return text;
  const phrases: string[] = [];
  for (const raw of text.split("\n")) {
    const row = raw.trim();
    if (!row || /^\|(?:\s*:?-+:?\s*\|)+$/.test(row)) continue;
    const cells = row.startsWith("|") ? row.split("|") : [row];
    const phrase = cells.map(c => c.trim()
      .replace(/^(?:[-*]\s+)?\[ \]\s*/, "")
      .replace(/^(?:[-*]\s+)?\[[xX]\]\s*/, "Done, "))
      .filter(Boolean).join(", ");
    if (phrase) phrases.push(/[.?!]$/.test(phrase) ? phrase : phrase + ".");
  }
  return phrases.join(" ");
}
