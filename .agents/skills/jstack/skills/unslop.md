# Unslop

Use to cut the patterns that mark text as machine-written from any writing: a reply, a doc, a commit message, a PR body, a skill file, a UI string under review. Other skills (**technical-writing**, **teach**, **recall**, **automate-me**) send their prose through this one. Type `/jstack unslop <text or file>` to run it alone.

## How this sits beside `writing.md`

`writing.md` is jstack's house style, and it is the short form of this skill. Where the two differ, `writing.md` wins. The two differences that matter most:

- **No em or en dashes at all**, and no hyphen standing in for one. Rule 13 below says the same; `writing.md` holds it without exception.
- **British spelling**: "behaviour", "colour", "centre", "organise", "licence" (noun). Code identifiers, CSS properties, API names and quoted text keep their own spelling.

`writing.md` also carries rules this catalogue does not: lead with what changes for the person, give each claim its evidence or label it measured, inferred or a guess, say what was not checked, quote the person's own words exactly with the date. Apply both.

## Method

Edit text to remove the patterns. Scan for the patterns below, then rewrite. Preserve the meaning and match the intended tone. Rewrite the sentence; do not just delete the flagged word and leave a hole.

Rule numbers are stable ids that other skills cite. A removed rule leaves a gap, so the list skips 1, 2, 4, 6 and 21 on purpose.

3. No trailing "-ing" phrases that add no fact ("highlighting...", "ensuring...").
5. No vague attributions ("experts believe"). Name the source or delete.
7. No AI vocabulary: additionally, crucial, delve, enhance, foster, landscape, pivotal, showcase, testament, underscore, vibrant. `writing.md` adds robust and seamless.
8. Say "is" or "has", not "serves as", "stands as", "boasts", "features".
9. No "not just X, but Y". State the point.
10. Do not force ideas into threes.
11. One name per thing. Repeat it.
12. No "from X to Y" unless X and Y sit on a real scale.
13. No em dashes, en dashes, or hyphens used as dashes, and no parentheses in their place. Use a period or a comma.
14. A colon goes before a list or an example, never mid-sentence as a connector.
15. Do not bold every proper noun or acronym.
16. No bold label and colon that restates its line ("**Performance:** Performance improved..."). A bold lead-in that ends in a period and adds new detail is fine.
17. Sentence case headings.
18. No decorative emojis.
19. Straight quotes.
20. No chatbot phrases ("I hope this helps!", "Let me know if...").
22. No praise or agreement openers. Respond directly.
23. Cut filler. "In order to" becomes "to". Delete "it is important to note that".
24. One hedge at most: "may".
25. No generic conclusions. State specific plans or facts.
26. No abstract metaphor nouns: substrate, wedge, vector, nexus, primitive, harness, surface, scaffolding, paradigm, ratchet, north star, flywheel. Use the concrete word. The exception is a name jstack defines and uses literally: `harness.md` (the tools and models jstack runs on), a ratchet (a count with a baseline it may not rise above), and a UI primitive or a surface when `project.md` names the concrete component or window. Outside those defined uses the rule holds.
27. Say what it does, not how it feels. Name the mechanism or the number. Cut a sentence that could appear unchanged in another project's docs.
28. One idea per sentence. Split a sentence the reader has to reread.
29. Active voice. Name the actor unless it is unknown or does not matter.
30. Cut adverbs or use a stronger verb. Give the number.
31. Use the plain word: "use", not "utilize" or "leverage".
32. No metaphor, aphorism, personified code, or figurative verb where a literal phrase exists.
33. Write whole sentences with their articles and verbs. Spell out arrows and abbreviations.

## Examples

| Before | After |
|---|---|
| "The new inspector panel seamlessly enhances the editing experience, ensuring users stay in flow." | "The inspector panel now edits a card's fields in place. You no longer open a dialog to change a title." |
| "Performance: Performance improved significantly." | "The table of 10,000 rows scrolls at 60 fps, up from 22." |
| "This serves as the single source of truth for layout." | "This file is the one place the layout is defined." |
| "Experts agree that optimistic updates are crucial." | "Optimistic updates show the change before the server answers, so a 300 ms round trip does not read as lag." |
| "The sync engine, our north star, gracefully handles conflicts." | "The sync engine merges two edits to one card by field. The later edit to a field wins." |

Source: adapted from pstack skills/unslop, MIT; changed for jstack.
