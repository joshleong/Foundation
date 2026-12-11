# Layout shift catalog

Use this in `layout-shift.md` Phase 4, or alone when reasoning from code about why something moved:
the causes of layout shift, grouped by what arrives or changes late. Each row says how the shift
shows in the report or video, why it happens, and the fix. Every fix follows one rule: make the
final size known before the content arrives.

The report names the element that **moved**. The cause is usually something above or beside it
that **changed size**. Look up the cause, not the element that moved.

## Fonts

| You see | Cause | Fix |
| --- | --- | --- |
| Every view shifts a few pixels at once, early in the load; text reflows and lines break in new places | A web font swaps in over a fallback with different metrics (`font-display: swap`) | A fallback `@font-face` matched to the web font's metrics (below). `next/font` does this; `fontaine` and Capsize generate it elsewhere. In a desktop shell, bundle the fonts with the app so they load from disk |
| Headings shift, body text does not | The heading font loads later than the body font, or is not preloaded | `<link rel="preload" as="font" type="font/woff2" crossorigin>` for the one or two fonts used in the first view, with a matched fallback |
| Text appears late, then pushes content when it does | `font-display: block` or a long invisible-text period, then layout with the real font | A matched fallback with `swap`, or `font-display: optional` where any swap is unacceptable (a first visit may show the fallback throughout; that is the trade) |
| Bold or italic text jumps separately from regular | Only the regular weight is preloaded; others are synthesised, then swapped | A variable font file for all weights, or preload the weights the first view uses |
| Icons render as letters, squares or nothing, then pop in | An icon font | Inline SVG icons with `width` and `height` attributes |

A matched fallback, so the swap changes the letterforms but not the layout:

```css
@font-face {
  font-family: "Inter Fallback";
  src: local("Arial");
  size-adjust: 107%;      /* generated values; do not guess them */
  ascent-override: 90%;
  descent-override: 22%;
  line-gap-override: 0%;
}

body {
  font-family: Inter, "Inter Fallback", system-ui, sans-serif;
}
```

Generate the numbers from the actual font files. Guessed overrides move the shift instead of
removing it.

## Images, video and embeds

| You see | Cause | Fix |
| --- | --- | --- |
| Content below a picture jumps down when it loads | `<img>` without `width` and `height` | `width` and `height` attributes with the intrinsic size, and `height: auto; max-width: 100%` in CSS. The engine derives the aspect ratio before a byte arrives |
| The same, for uploaded pictures or pictures from a store | Dimensions unknown at render | Store width and height at upload and render them. For Markdown or rich text, add dimensions when rendering |
| The avatar slot is 0 by 0, then 32 by 32 | Avatar `<img>` with no size, or size only on the loaded image | Size the avatar's wrapper, not the image; the fallback (initials, an icon) takes the same box |
| `next/image` with `fill` collapses | The parent has no size | Give the parent an explicit size or `aspect-ratio` |
| A video or iframe pops from 300 by 150 to its real size | The default size of a replaced element | `aspect-ratio: 16 / 9; width: 100%` on it or its wrapper |
| An embed (a map, a post) grows in steps | The embed script injects content of unknown height | A wrapper with a `min-height` matching the usual rendered height, the embed inside it |
| An SVG shows huge, then shrinks | Inline SVG with no `width` and `height` renders at 300 by 150 or full width until CSS arrives | `width` and `height` attributes on every inline SVG |
| A carousel's height changes from slide to slide | Slides of different heights | Fix the height to the tallest slide, or use `aspect-ratio` on the track |
| A card's preview (a render, a chart, a model) pops in and grows the card | The preview has no reserved size | The card face reserves the preview's box at its final aspect ratio; a placeholder fills it until the preview arrives |

## Async data

| You see | Cause | Fix |
| --- | --- | --- |
| A section appears between existing ones after load, pushing everything down | A block rendered only once data says it should exist ("3 pending invites", a warning, an upsell) | Decide where it goes before you know if it exists: reserve its space, move it where it pushes nothing (the end of the view, an overlay), or render it with the first paint |
| The list area is a small spinner, then a tall list | The loading state is much smaller than the content | A skeleton at the content's size (see Skeletons) |
| Filtering, sorting or paging collapses the list to a spinner and back | Data cleared while refetching | Keep the previous data on screen while the next loads (`placeholderData: keepPreviousData` in TanStack Query, `keepPreviousData` in SWR), with a quiet pending mark |
| A `<Suspense>` boundary with `fallback={null}` pops content in | A fallback with no size | A fallback at the content's size |
| A `React.lazy` or `dynamic()` component appears late and pushes content | A lazy chunk with no placeholder | A `loading` fallback at the component's size, or do not lazy-load what is in the first view |
| Table columns reflow when rows arrive or the sort changes | Auto table layout recomputes column widths from content | `table-layout: fixed` with explicit column widths, and `tabular-nums` on numeric columns |
| A count in a heading ("Members (12)") appears and shifts the heading's neighbours | The count renders only when loaded | Reserve its width, or put it where growth pushes nothing |
| Cards on a board rearrange as each card's content arrives | Cards sized by their content in a flowing layout | Cards keep the size stored with them; content fills a face of known size |

## Skeletons

A skeleton the wrong size is a layout shift with extra steps.

| You see | Cause | Fix |
| --- | --- | --- |
| Rows grow slightly when real content replaces the skeleton | A text skeleton sized to `font-size` instead of `line-height` (a 14 px bar for 14/20 px text is 6 px short a line) | Skeleton bars sit inside a box of the line's full `line-height` |
| The list grows or shrinks when it loads | The skeleton shows a fixed 3 rows, the data has 10 (or 1) | The skeleton count from the page size, or the count from the last visit |
| Spacing between items changes on load | The skeleton has different padding, margins or gaps from the real item | Render the real component in a loading state (`<Row loading />`), so the skeleton cannot drift from it |
| Card heights change on load | The skeleton lacks an optional line the real card has (description, tags) | The skeleton includes every line the typical item has |

## Text and numbers

| You see | Cause | Fix |
| --- | --- | --- |
| Text next to a number jitters when it updates (timers, figures, counters, progress) | Proportional digits: "1" is narrower than "0" | `font-variant-numeric: tabular-nums` |
| A count from 9 to 10, or a time from "9m" to "10m", pushes its neighbours | The string gets longer | `min-width` in `ch` for the realistic maximum, or place it where growth pushes nothing (right-aligned at the end of a row) |
| A button resizes when its label changes (Save to Saving, Copy to Copied, Run to Running) | The button's width comes from the current label | Stack every label in one grid cell and hide the inactive ones with `visibility: hidden`, so the button is always as wide as its longest label (below) |
| A button resizes when a spinner replaces its label | The spinner is narrower than the text | Keep the text in place with `visibility: hidden` and lay the spinner over it |
| Text shifts when it turns bold on hover or selection | Bold text is wider | Reserve the bold width with a hidden bold copy (below) |
| A whole line reflows when a variable font's weight animates | Weight changes width | As for bold; or animate something that does not change width |

The widest-label button:

```css
.button-labels {
  display: inline-grid;
}

.button-labels > * {
  grid-area: 1 / 1;
}

.button-labels > [data-hidden] {
  visibility: hidden;
}
```

The hidden bold copy, for tabs and navigation:

```css
.tab::after {
  content: attr(data-text);
  font-weight: 600;
  visibility: hidden;
  display: block;
  height: 0;
  overflow: hidden;
}
```

## Interaction states

| You see | Cause | Fix |
| --- | --- | --- |
| A card or tab nudges 1 or 2 px on hover, focus or selection | A border appears only in that state | A transparent border in every state, coloured in the active one, or `box-shadow` or `outline` instead of `border` |
| The submit button moves down when an error appears | The error message is rendered in the flow below the input | Reserve one line for the message under each input, or show errors where they push nothing (a summary above the form) |
| A "Saved" or "Copied" label appears next to a button and pushes it | Inline status inserted in the flow | Reserve its space, or show it as a tooltip or a toast |
| A toast pushes the view | A toast in the document flow | Toasts are always fixed-position overlays |
| A row of items rearranges when one expands | Expanding inline | Expected when the person pressed it. If it happens by itself (a preview that expands on its own), reserve the space or use an overlay |
| Content moves a second after a press, not during it | The press's result arrived late and was inserted | Expected movement does not cover late results: show the pending state at its final size at once, then fill it |
| A presence avatar or a "someone is here" chip appears and pushes a toolbar | Presence rendered in the flow | Reserve the presence slot, or place it where growth pushes nothing |

## Overlays and scrollbars

Test these with scrollbars always visible (macOS: System Settings, Appearance, Show scroll bars,
Always). Overlay scrollbars hide this whole class of bug from you, not from people on Windows, where
a WebView2 shell shows classic scrollbars by default.

| You see | Cause | Fix |
| --- | --- | --- |
| The whole view shifts left by about 15 px when data arrives | The view became long enough to scroll, so a scrollbar appeared | `scrollbar-gutter: stable` on `html` or the scrolling panel |
| The view shifts right when a dialog or menu opens | Scroll lock sets `overflow: hidden` on `body`, removing the scrollbar | `scrollbar-gutter: stable` on `html`, or compensate with `padding-right` equal to the scrollbar width (Radix and React Aria do this; check fixed headers get it too) |
| A banner slides in at the top and pushes the view | A banner inserted in the flow after load | Render it with the first paint, or make it a fixed overlay at the bottom |
| A "new version available" bar pushes content mid-session | The same, after load | A fixed overlay or a toast |

## Viewport units on mobile

| You see | Cause | Fix |
| --- | --- | --- |
| Full-height regions resize while scrolling on a phone | `dvh` tracks the browser toolbar as it collapses, so layout recomputes mid-scroll | `svh` for layout heights (the small, stable viewport); `dvh` only for full-screen overlays that should follow the toolbar |
| The bottom of a `100vh` region hides behind the toolbar | `vh` is the large viewport on mobile | `svh` |
| Content shifts sideways by the scrollbar's width | `100vw` includes the scrollbar | `width: 100%` |

## Server rendering and hydration

The server renders one layout, the client another, and the person watches the swap.

| You see | Cause | Fix |
| --- | --- | --- |
| The header shows "Sign in", then swaps to an avatar and menu | The session is read only on the client | Read the session on the server. If you cannot, render a placeholder at the signed-in layout's size |
| The sidebar renders open, then collapses (or the reverse) | Its state is stored in `localStorage` | Store it in a cookie and read it on the server; in a desktop shell, read it before the first paint |
| The theme toggle, logo or a layout that depends on the theme swaps after load | The theme is resolved on the client | A blocking inline script in `<head>` that sets a `data-theme` attribute before paint, with CSS keyed off it |
| The narrow layout renders, then the wide one (or the reverse) | `useMediaQuery` returns a default on the server | CSS media queries for layout; JS media queries only for behaviour |
| A component renders nothing, then appears | `if (!mounted) return null` | Render the server-safe version at the same size, not nothing |
| Dates or numbers change length after hydration | Formatted with a different locale or time zone on server and client | Pass the person's locale and time zone to the server, or render a fixed-width placeholder |
| Unstyled content flashes, then reflows | The view's CSS arrives after its HTML (a late chunk, runtime CSS-in-JS) | Critical CSS in `<head>`; server-side style extraction for CSS-in-JS |

## Scroll position

| You see | Cause | Fix |
| --- | --- | --- |
| Content you are reading moves when something loads above it | Items or pictures inserted above the viewport | `overflow-anchor: auto` (the default where supported, not everywhere; check WebKit). Better: do not insert above the reader. Show a "3 new" pill and insert on press |
| Loading older messages at the top of a chat jumps the view | Content prepended without keeping the position | Measure `scrollHeight` before inserting and add the difference to `scrollTop` after |
| A link to a section lands in the wrong place | Content above the target loaded after the scroll | Reserve space for content above (the other fixes here), and `scroll-margin-top` for sticky headers |
| Going back restores the wrong position | The list was not loaded when the position was restored | Restore after the data is ready, or cache the list so it renders at once |
| The canvas view jumps when a board finishes loading | The camera was fitted to a partial board, then refitted | Fit the camera once, to the stored view or after the board's bounds are known |

## Third-party content

| You see | Cause | Fix |
| --- | --- | --- |
| An embedded slot collapses, expands or changes size | Its size is unknown until filled | `min-height` for the usual size served there; never collapse an empty slot after load |
| A chat widget, consent manager or feedback tab pushes content | A widget injected into the flow | A fixed-position overlay |
| Embedded third-party content shifts internally | Shifts inside cross-origin iframes are not reported to the page | Watch the video; reserve the iframe's size from outside |

## Animation

| You see | Cause | Fix |
| --- | --- | --- |
| Elements around an animating element move during the animation | Animating `height`, `width`, `top`, `margin` or `padding` moves its neighbours | `transform` and `opacity` for motion that should not affect layout. If the neighbours should move (an accordion), that is expected movement, not a shift |
| A sticky header changes height when it becomes sticky, shifting content under it | The header shrinks or grows on scroll | Keep the header's height in the flow constant; scale its contents with `transform` |
| A panel opening pushes the canvas every frame | The panel's width or the canvas's margin animates | A floating panel moves by transform; a docking panel commits the layout once (`recipes.md`, "Panel sliding in") |

## What the measurement misses

The Layout Instability API reports elements whose start position changed between frames. It does
not report:

- movement done with `transform` (by design: transforms do not affect layout), which includes most
  canvas content;
- shifts inside cross-origin iframes;
- an element that grows without moving anything (a box growing at the end of the view);
- shifts entirely outside the viewport.

Watch every video for movement the report does not list. Text whose width changes in place is the
most common miss: if nothing beside it moves, the API sees nothing, but the person sees the text
jitter.

Source: adapted from Emil Kowalski's skills fix-layout-shift CATALOG, MIT; changed for jstack.
