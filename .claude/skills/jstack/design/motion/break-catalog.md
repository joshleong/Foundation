# Worst-case catalog

Use this in `break.md` Phase 2, or whenever a fixture, a seed or a specimen needs realistic values
that break interfaces. The values are grouped by what kind of value the component renders. Use the
rows that apply to the fields in your Phase 1 table. Each value is something a real person could
produce; the note says what it tends to break.

Use `example.com`, `example.org` or `.test` domains for emails and URLs, so the fixture never points
at a real inbox or site. The names below are made up from common naming patterns.

## People and names

| Value | Breaks |
| --- | --- |
| `Aleksandra Wiśniewska-Kowalczyk` | Long, hyphenated, diacritics; wraps to two lines, and the hyphen is a line-break point |
| `Christopher Alexander Montgomery III` | Long with a suffix; naive first-and-last initials give `CI` |
| `Konstantin Oberhauser-Wettstein` | Long and compound; overflows single-line rows |
| `Jo` | Two letters; leaves the name column mostly empty |
| `J` | One letter; one-character initials, and a very small target if the name is the link |
| `Ólafur Darri Ólafsson` | A leading accented capital; upper-casing and sorting, initials `ÓÓ` |
| `Đặng Thị Ngọc Hân` | Stacked Vietnamese diacritics; clipped by a tight `line-height` with `overflow: hidden` |
| `王秀英` | CJK, no spaces; "first and last word" initials find one word, and CJK breaks anywhere |
| `نور الهدى عبد الرحمن` | RTL; punctuation and icons land on the wrong side without `dir="auto"` |
| `Seán O'Brien-Ó Súilleabháin` | An apostrophe and accents; escaping, initials, search |
| `María José de la Cruz y Fernández` | Lower-case particles; initials `Md` or `MF`, sorting by "last name" |
| `dana` | All lower case; initials should still be upper case |
| `🦊 Fox` | Emoji first; `.charAt(0)` returns half a surrogate pair (`�`) |
| `👩🏽‍💻 Priya` | A ZWJ emoji sequence; `.length` is 7 or more, and slicing breaks it into pieces |
| `  Sam   Lee ` | Leading, trailing and repeated spaces; initials from empty words, odd gaps |
| *(missing)* | No name at all, only an email; the interface must fall back to something |
| An agent's name: `Research agent (claude-opus, run 41)` | A machine-made name with brackets and a version; long, and the part that differs is at the end |

## Emails, URLs, identifiers

Unbreakable strings: they have no spaces, so the browser has nowhere to wrap them.

| Value | Breaks |
| --- | --- |
| `bartholomew.fitzgerald@northwind-industries-holdings.example.com` | The classic. Pushes every sibling off the row without `overflow-wrap: anywhere` |
| `a@b.test` | The shortest realistic; a layout that assumed a long email looks empty |
| `first.last+billing-notifications@example.com` | Plus addressing; validation that rejects `+`, display that truncates the meaningful part |
| `ops@sub.department.region.example.test` | Many subdomains; "domain" extraction |
| `https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved` | A long URL; overflow, and end truncation hides the part that differs |
| `9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f` | A UUID; monospace width, a candidate for middle truncation |
| `Q3 Board Deck FINAL (revised) v12 [approved by legal].pdf` | A file name; end truncation hides the version and extension; brackets in paths |
| `IMG_20250914_183022_HDR_portrait_edited_edited.HEIC` | A camera file name; unbreakable, upper-case extension |
| `@a` / `@thisisaverylongusernamethatisallowed` | Handle extremes |
| `AGV-019-B-REWORK-2` | A machine or station identifier; mono, never wraps, and sits in a chip (`design/taste.md`) |

## Labels, titles and copy from data

| Value | Breaks |
| --- | --- |
| `Senior Product Design Engineer, Platform Infrastructure` | A long job title; wraps to three lines in a secondary slot |
| `Invitation expired 12 days ago` | A long status badge; it wraps or squeezes the name column |
| `Benachrichtigungseinstellungen` | A German compound (30 characters, no spaces); label overflow, unbreakable |
| `Paramètres de confidentialité et de sécurité` | French for "Privacy & security"; interface copy runs about 30% longer in translation |
| Twelve tags on one item: `design`, `frontend`, `q3`, `urgent`, `needs-review`, ... | Tag rows that wrap into a wall; needs a `+8` overflow |
| A tag named `customer-feedback-from-enterprise-onboarding` | One tag wider than its container |
| `Untitled` / an empty string / `   ` | A missing title; a collapsed heading, a zero-height row, an untitled card |
| `<script>alert(1)</script>` / `&amp;` / `**bold**` | Escaping; must render as literal text |
| `Line one` and a newline and `Line two` | A newline in a single-line field; doubles the row height or is silently dropped |
| A 2,000-character pasted description | Clamps, "show more", and a textarea that grows |
| A card title an agent wrote: a whole sentence of 140 characters | A head that grows past two lines (`design/critique.md` pass 13) |
| A lane condition: `is true when the reviewer has approved every image` | A tag far longer than two or three words (`design/flow.md`) |

## Numbers and money

| Value | Breaks |
| --- | --- |
| `0` | Zero states: "0 members", an empty progress bar, division by zero in percentages |
| `1` | Plurals: "1 members", "1 days ago" |
| `1284` | Needs a thousands separator: `1,284` |
| `1000000` | The width of a count badge; use the compact `1M` where precision does not matter |
| `12345678.9` as currency | `$12,345,678.90`; overflows totals columns |
| `-42.5` | The minus sign, red colour logic, parentheses in accounting formats |
| `0.1 + 0.2` | `0.30000000000000004` rendered raw |
| `142%` / `-3%` | Progress bars and meters past their bounds |
| `null` / `undefined` / `NaN` | Rendered literally |
| `1.284` in `de-DE` against `1,284` in `en-US` | Locale formatting; hard-coded separators are wrong for half the world |
| A value that changes live (`99` to `100`) | A width jump and jitter without `tabular-nums` |
| `0.000012 mm` / `12000 kN` | Engineering values with units; unit spacing, scientific notation, significant figures |

## Collections

| Value | Breaks |
| --- | --- |
| 0 items | The empty state, and whether one exists at all |
| 1 item | Grids that look broken with one card; "1 of 1" |
| Exactly the page size, and the page size plus 1 | Off by one in "Showing 40 of 40"; paging that shows an empty page 2 |
| 1,000 or more items, not paged | Scroll performance, render time, memory; also "Showing 40 of 1,284" copy |
| One item 10 times the size of the others | Masonry and grid rows stretching to the tallest item |
| Items with identical names | Lists where the name is the only distinguishing field |
| 500 cards on one board, 200 lanes | Pan and zoom frame rate, lanes going muddy (`design/flow.md`: check 20 or more lanes) |
| A card with 12 input bays | A face that must grow to hold its bays (`design/flow.md`) |

## Time

| Value | Breaks |
| --- | --- |
| Now | "0 seconds ago" instead of "just now" |
| 12 days ago, 11 months ago, 3 years ago | Relative time thresholds; switch to an absolute date after 7 days |
| A future date | "in 3 days" against "-3 days ago" |
| `1970-01-01` | A zero time stamp shown as a real date |
| `2025-12-31T23:30:00-08:00` | Shows as a different day in UTC and in the person's time zone |
| A very long duration (`1,284 hours`) | Duration formatting that never rolls up to days |
| A run that has been going for 3 days | Elapsed timers that assume minutes |

Use `Intl.RelativeTimeFormat` and `Intl.DateTimeFormat`, not hand-built strings.

## Images and media

| Value | Breaks |
| --- | --- |
| An avatar URL that returns 404 | A broken-image icon instead of the initials fallback |
| No avatar at all | The fallback itself: initials, colour, the same size as real avatars |
| A 4000 by 200 panorama as an avatar or cover | Distortion without `object-fit: cover` |
| A 200 by 4000 tall picture | The same, on the other axis; can also blow out a card's height |
| A transparent PNG logo; a dark logo in night | Invisible on its background |
| A slow-loading picture | Layout shift without fixed dimensions or `aspect-ratio` (`layout-shift-catalog.md`) |
| A card preview that failed to render | An empty face with no word for why |

## States

| Value | Breaks |
| --- | --- |
| Loading | Skeletons that do not match the final layout; spinners that shift content |
| An error from the API | No error state, or a raw message (`TypeError: Cannot read properties of undefined`) |
| Partial data | Some optional fields filled, others not, in one list; misaligned rows |
| Every status at once | All enum values in one list (`active`, `invited`, `expired`, `suspended`); badge widths vary |
| No permission (a viewer) | Disabled actions; does the row still lay out the same? |
| The current person in the list | "You" labels; actions that should not apply to yourself |
| Offline, stale, unknown | A figure with no source or age; jstack says unknown says unknown (`design/critique.md` pass 13) |
| Working, held for the owner, archived | Every state a card can be in (**Design** step 1's inventory) |

## Environment

Not data, but checked the same way: flip to the worst case, then change these.

| Condition | Breaks |
| --- | --- |
| A container at 320 px | Every overflow above, at once |
| A narrow side panel | Components designed full width, reused in a 280 px column |
| 2560 px wide | Lines too long to read, content stranded on one side |
| Browser zoom 200% or a large text setting | Fixed heights that clip growing text |
| Night | Hard-coded colours, invisible borders and logos, shadows that vanish |
| `dir="rtl"` | Icons, chevrons, padding, and the order of trailing actions |
| A touch device | Actions shown only on hover (the ••• that appears on hover) are unreachable |
| Windows at 150% display scaling | Hairlines landing between device pixels, blurred small type (`performance.md`) |
| Scrollbars always visible | Widths that assumed overlay scrollbars (`layout-shift-catalog.md`) |

Source: adapted from Emil Kowalski's skills break-ui CATALOG, MIT; changed for jstack.
