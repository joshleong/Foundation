# States and edge cases

Use this before a surface is called finished, and whenever one breaks on real data: empty,
loading, error, offline, unknown, a 200-character name, ten thousand rows, a person with no right to
edit, an action that cannot be taken back. A design that only works with perfect data is not
ready. `playbooks/design.md` step 1 asks for the surface's inventory of states (empty, loading,
working, ok, offline, unknown, error, stub); this file is how each is designed and tested.

## Find the weak points

Test with what real people and real systems will throw at the surface.

1. **Extreme inputs:**
   - very long text (names, titles, paths, descriptions);
   - very short text (empty, one character);
   - special characters (emoji, right-to-left text, accents, combining marks);
   - large numbers (millions, billions, many decimals, negatives);
   - many items (1,000 and more rows, 50 and more options, hundreds of tabs or layers);
   - no data at all.
2. **Error scenarios:**
   - network failures (offline, slow, timeout, a request that never returns);
   - server errors (400, 401, 403, 404, 409, 429, 500);
   - validation errors;
   - permission errors;
   - rate limits;
   - concurrent changes (two people, or a person and an agent, editing one thing).
3. **Internationalisation:**
   - long translations (German about 30 % longer than English);
   - right-to-left languages (Arabic, Hebrew);
   - other scripts (Chinese, Japanese, Korean, Cyrillic) and emoji;
   - date, time, number and currency formats (1,000 against 1.000).

## The states every working surface has

| State | What the person sees |
|---|---|
| First run | what will be here, why it matters, and the one action that starts it (`design/craft/first-use.md`) |
| Empty after use | a light touch: it is empty because they emptied it; one way to add again |
| No results | the query or filter that caused it, and a way to change or clear it |
| Loading | the layout already in place, a skeleton in the shape of the content, the real operation named when the wait is long |
| Working | progress on the thing itself (a run moving, a row filling), determinate when the system knows how far along it is |
| Ok | the content, with nothing announcing that it is fine |
| Partial | what arrived, and a plain note on what did not |
| Stale | the data, with its age, and a way to refresh |
| Unknown | "unknown" said in words, never a zero or a dash that could be read as a value |
| Offline | what still works, what is queued, and that changes will send when the connection returns |
| Error | what failed, why if known, and how to recover, with the action that does it |
| No permission | why, who can grant it, and what this person can still do |
| Stub | a feature not built yet says so plainly, with what to use instead |

Every interactive component also has default, hover, focus, active, disabled, loading and error.
Do not ship half of them.

## Text overflow and wrapping

Long text handling in CSS:

```css
/* One line with an ellipsis */
.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Several lines, then clamp */
.line-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Allow long words to wrap */
.wrap {
  overflow-wrap: break-word;
  hyphens: auto;
}
```

Flex and grid children that hold text:

```css
/* Let a flex child shrink below its content, so it can truncate */
.flex-item {
  min-width: 0;
  overflow: hidden;
}

/* The same for grid items */
.grid-item {
  min-width: 0;
  min-height: 0;
}
```

- Every truncation shows its full text somewhere: a tooltip, the focus state, the detail view
  (`design/craft/type.md`, "Truncation and wrapping").
- Containers grow with their text; a fixed height on a text container is a bug waiting for a
  translation.
- Test at 200 % zoom and with the system text size raised.

## Internationalisation

**Text expansion.**

- Leave 30 to 40 % room for translations.
- Use flex and grid that adapt to content; avoid fixed widths on text containers.
- Test with the longest language you ship (usually German).

```jsx
// Bad: assumes short English text
<button className="w-24">Submit</button>

// Good: the button takes the width of its words
<button className="px-4 py-2">Submit</button>
```

**Right-to-left.**

```css
/* Logical properties mirror by themselves */
margin-inline-start: 1rem;     /* not margin-left */
padding-inline: 1rem;          /* not padding-left and padding-right */
border-inline-end: 1px solid;  /* not border-right */

/* Or flip a directional icon */
[dir="rtl"] .arrow { transform: scaleX(-1); }
```

**Arabic-script specifics** (Arabic, Persian, Urdu, Pashto, Kurdish):

- Keep the zero-width non-joiner (U+200C). Persian and Kurdish use it between the parts of a
  compound word to break cursive joining while keeping the word together. A filter or sanitiser
  that strips it changes the meaning. Never normalise it away.
- Handle Yeh and Kaf variants. Persian uses ی (U+06CC) and ک (U+06A9); Arabic uses ي (U+064A) and
  ك (U+0643). Store the original form. For search and validation, treat the matching letters as
  equal, so input from an Arabic keyboard matches Persian text. Rejecting one variant locks out the
  people whose keyboard sends the other.
- Use locale digits. Persian (`fa-IR`) and Arabic locales use Eastern Arabic-Indic numerals. Use
  `Intl.NumberFormat` with the right locale rather than hard-coded Western digits.

```javascript
new Intl.NumberFormat('fa-IR').format(1234); // ۱٬۲۳۴
new Intl.NumberFormat('ar-SA').format(1234); // ١٬٢٣٤
```

- Respect calendars. Persian users expect the Solar Hijri calendar; many Arabic-speaking users
  expect the Hijri calendar. Use `Intl.DateTimeFormat` with the locale or a calendar parameter.

```javascript
new Intl.DateTimeFormat('fa-IR').format(new Date());
new Intl.DateTimeFormat('ar-SA-u-ca-islamic').format(new Date());
```

**Character sets.** UTF-8 everywhere. Test with Chinese, Japanese and Korean, and with emoji (two
to four bytes each, and a length in UTF-16 that is not the number of characters a person sees).

**Dates, times and numbers.**

```javascript
new Intl.DateTimeFormat('en-US').format(date); // 1/15/2024
new Intl.DateTimeFormat('de-DE').format(date); // 15.1.2024

new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD'
}).format(1234.56); // $1,234.56
```

**Plurals.**

```javascript
// Bad: assumes English plurals
`${count} item${count !== 1 ? 's' : ''}`

// Good: an i18n library with real plural rules
t('items', { count })
```

## Errors

**Network errors:** a clear message, what happened, a retry action, an offline mode where it makes
sense, and timeouts handled (a request that never answers is shown as failed after a stated time,
not as loading forever).

```jsx
{error && (
  <ErrorMessage>
    <p>Could not load the runs. {error.message}</p>
    <button onClick={retry}>Try again</button>
  </ErrorMessage>
)}
```

**Validation errors:** inline, beside the field; specific; suggest the correction; do not block
submission needlessly; keep the person's input.

**Server errors by status:**

- 400: show the validation errors.
- 401: send the person to sign in, and bring them back where they were.
- 403: show a permission state (below).
- 404: a not-found state with a way back.
- 409: a conflict: show both versions or what changed, and let the person choose.
- 429: the rate limit, and when they can try again.
- 500: a plain error, a retry, and where to report it.

**Contain failures.** One failing component never blanks the whole interface. A panel that cannot
load shows its own error state; the rest of the screen keeps working.

**Graceful degradation.** Pictures carry alt text; features that need a newer capability are
detected (not the browser), with a fallback that still works.

## Edge cases and boundaries

**Empty states** for: no items, no search results, nothing new, no data to show. Each gives a clear
next action (`design/craft/first-use.md` has the five parts of a first-run empty state).

**Loading states** for: the first load, loading more, refresh. Show what is loading ("Loading your
runs") and a time estimate for long operations.

**Large data sets:** pagination or virtual scrolling, search and filter, and never all 10,000 rows
at once (`design/craft/performance.md`).

**Concurrent operations:**

- prevent double submission (the button shows it is working and ignores a second press);
- handle race conditions (the last request to start is not always the last to finish);
- optimistic updates with a rollback that tells the person what was undone;
- conflict resolution when two people edit one thing.

**Interrupted gestures** (custom sliders, drag surfaces, resize handles, scrollable control strips):

- a second finger or pointer lands mid-drag: the first drag keeps its pointer or ends cleanly, and
  never jumps to the new one;
- the browser cancels the gesture to scroll (`pointercancel`), capture is lost
  (`lostpointercapture`), the pointer is released outside the control, or the window loses focus
  (`blur`) mid-drag: clear the dragging state and release capture;
- after each of these, the next tap or drag works without a reload.

**Permission states:** no right to view, no right to edit, read-only mode. The surface says why, who
can grant access, and shows what the person can still do. A control a viewer cannot use is shown
disabled with the reason, or not shown, by one rule kept across the product; it is never shown
enabled and then refused.

## Undo and destructive actions

- **Prefer undo to confirmation.** Where recovery is safe, act at once and offer undo in a short
  notice ("Card moved to trash. Undo"), kept for long enough to read and act on (about 5 to 10
  seconds, and longer for big changes). A deletion has somewhere it went: a trash, an archive, a
  history (`design/taste.md`).
- **Undo is a stack, not a single step,** with the keyboard shortcut the platform expects (Ctrl Z
  or Cmd Z, and redo), and it covers the actions a person would expect it to (moves, edits,
  deletes), not only text.
- **Confirm only what cannot be undone,** or what affects many things or other people. The
  confirmation names the action and its object and its consequence ("Delete 14 runs? Their logs
  are removed for everyone."), and the button repeats the verb ("Delete 14 runs"), never "OK" or
  "Yes".
- **Scale friction to the damage.** Deleting one draft: undo. Deleting a shared project: a
  confirmation that names it, and for the gravest cases typing its name.
- **Destructive actions sit apart** from the safe ones, never as the default button, never where a
  slip of the pointer reaches them.
- **The project's own rules** may require more (a confirmation the server checks, data archived and
  never removed); `project.md` names them, and they win.

## Input validation

**In the interface:** required fields, formats (email, phone, URL), length limits, patterns and
custom rules, each stated before submission.

```html
<input
  type="text"
  maxlength="100"
  pattern="[A-Za-z0-9]+"
  required
  aria-describedby="username-hint"
/>
<small id="username-hint">
  Letters and numbers only, up to 100 characters
</small>
```

**On the server, always:** never trust the interface alone; validate and sanitise every input,
protect against injection, limit rates.

## Accessibility resilience

- **Keyboard:** every function reachable; a logical tab order; focus managed in dialogs (moved in,
  trapped while open, returned on close); a way to skip past long repeated content.
- **Screen readers:** labels on every control; live regions that announce changes (loading,
  saved, errors); alt text that carries the picture's information; semantic elements.
- **High contrast:** check Windows high-contrast mode and forced colours; never rely on colour
  alone.

## Performance resilience

- **Slow connections:** skeletons, progressive loading of images, optimistic updates, offline
  support where the product needs it.
- **Memory leaks:** remove event listeners, cancel subscriptions, clear timers and intervals,
  abort pending requests when a view closes.
- **Throttle and debounce:**

```javascript
// Debounce a search field
const debouncedSearch = debounce(handleSearch, 300);

// Throttle a scroll handler
const throttledScroll = throttle(handleScroll, 100);
```

## Testing

**By hand:** extreme data (very long, very short, empty); other languages; offline; a throttled
slow connection; a screen reader; keyboard only; the oldest browser or shell version supported.

**Automated:** unit tests for edge cases; integration tests for error paths; end-to-end tests for
the critical paths; one behavioural regression test for each confirmed gesture fix, when the
project's runner can drive input; visual regression; accessibility checks (axe or the project's
gate).

**Avoid:**

- assuming perfect input;
- ignoring other languages;
- generic error messages ("An error occurred");
- forgetting offline;
- trusting validation in the interface alone;
- fixed widths for text;
- assuming English-length text;
- blocking the whole interface when one component fails.

## Verify

Test with edge cases, in the running product:

- **Long text:** names of 100 characters and more.
- **Emoji:** in every text field.
- **Right-to-left:** Arabic or Hebrew.
- **CJK:** Chinese, Japanese, Korean.
- **Network:** disconnect, throttle.
- **Large data:** 1,000 and more items.
- **Concurrent actions:** press submit ten times quickly.
- **Interrupted gestures:** a second finger mid-drag, scroll across the control, release outside
  it, switch windows mid-drag; then drag again.
- **Errors:** force each server error and check each error state.
- **Empty:** remove all data and check each empty state.
- **Undo:** do, undo, redo each destructive action.

For gestures, say what produced the evidence (an emulated viewport, synthesized touch through the
browser tool, which engine, a physical device) and name what stayed untested. When the edge cases
hold, finish with `design/review/polish.md`.

Source: adapted from impeccable reference/harden.md, with parts of reference/clarify.md, reference/onboard.md and reference/operate.md, Apache-2.0; changed for jstack.
