# Performance: what makes an interface feel slow, measured

Use this when a surface feels slow or heavy, or before shipping anything that renders a lot, moves a
lot or starts up: a press that answers late, a drag that stutters, a list that hitches as it
scrolls, a panel that takes a beat to open, an app window that appears blank, a tab that grows to a
gigabyte. Performance is a feature. Find the real bottleneck for this surface, fix it, then measure.
Do not optimise what is not slow.

## What a person feels

| Moment | Budget | What happens over it |
|---|---|---|
| Feedback on a press, a key, a hover | under 100 ms, ideally the next frame | the press feels missed; people press again |
| A frame during drag, scroll or animation | 16.7 ms at 60 Hz, 8.3 ms at 120 Hz | stutter, the pointer and the thing come apart |
| An interaction's next paint (INP) | under 200 ms | the app feels sluggish |
| A panel, a dialog, a view switch | under 300 ms to useful content | the person waits and loses the thread |
| An operation with progress | over 1 s shows progress; over 10 s shows how long and lets them do something else | the person assumes it hung |
| A desktop app's first window | the frame drawn at once; work in under 1 to 2 s | the app looks broken |
| Layout stability (CLS) | under 0.1 | things jump under the pointer; mis-clicks |

Perceived speed counts: an instant acknowledgement and an optimistic result feel faster than a
quicker operation that shows nothing until it is done.

## Measure first

1. **The current state:**
   - **Interaction latency:** time from input to next paint for the interactions that matter
     (INP in the browser's performance panel, or the project's own trace).
   - **Frames:** frame times during drag, scroll, zoom and animation; dropped frames; long tasks
     (over 50 ms) on the main thread.
   - **Load:** time to the first frame and to a usable surface; for the web, LCP and FCP; for a
     desktop shell, time to first window and to first content.
   - **Bundle:** script, style and asset sizes, and what loads before the first paint.
   - **Memory:** heap size after a session of real use; growth that never comes back (a leak).
   - **Network:** request count, payload sizes, the waterfall, requests that block rendering.
2. **The bottleneck:** what is slow (start-up, an interaction, an animation, a list)? What causes it
   (large payloads, expensive script, layout thrash, paint, too many DOM nodes, re-renders)? How bad
   (noticeable, annoying, blocking)? Who is affected (everyone, low-end machines, large data sets,
   slow connections)?

**The instruments.** Use the performance gate `project.md` names first (a frame trace, a start-up
timer, a size budget); it is the project's agreed measure. Then the session's browser tool for a
performance trace, the console, and the network log. Record the numbers before and after the change
in the evidence folder. "It feels faster" is not a measurement; "drag frame p95 went from 31 ms to
12 ms" is.

Measure on the machines people use, with realistic data (a board with 500 cards, a table with 50,000
rows), not on the fastest development machine with an empty account. A hidden or background window
throttles timers and frames; measure with the window visible.

## Rendering

**Avoid layout thrashing:**

```javascript
// Bad: alternating reads and writes forces a layout each time
elements.forEach(el => {
  const height = el.offsetHeight; // read: forces layout
  el.style.height = height * 2;   // write
});

// Good: all reads, then all writes
const heights = elements.map(el => el.offsetHeight);
elements.forEach((el, i) => {
  el.style.height = heights[i] * 2;
});
```

**Keep the DOM small and the work contained:**

- `contain` on independent regions (a panel, a card, a list row) so a change inside does not lay out
  the whole page.
- Fewer and shallower nodes: a flatter tree is faster to style and lay out.
- `content-visibility: auto` for long sections off screen.
- Virtual scrolling for long lists and tables: render only the rows in view (a hand-rolled window for
  simple cases, TanStack Virtual or the project's library for complex ones).

**Paint and composite:**

- `transform` and `opacity` are the reliable properties to animate. Blur, filters, masks, clip paths,
  shadows and colour changes are allowed when they carry meaning, bounded to small, isolated areas.
- Do not animate layout-driving properties (`width`, `height`, `top`, `left`, margins) casually; use
  transforms, FLIP or grid techniques.
- `will-change` only on what is about to animate, removed after; applied broadly it creates layers
  and costs memory.
- `backdrop-filter` is expensive: one per composited region at most, never on something that moves
  every frame over a large area (`project.md` may set a stricter rule).
- Large shadows and blurs on many elements repaint slowly; prefer one tone step and a hairline
  (`design/taste.md`).

## Interaction and animation

- **Answer input in the same frame:** acknowledge the press (a tone step, a pressed state) before any
  slow work starts.
- **Break up long tasks.** Anything over 50 ms on the main thread delays every input; yield (a
  scheduler, `setTimeout(0)`, chunks) or move it off.
- **Move heavy work off the main thread:** Web Workers for parsing, search indexing, geometry and
  image processing; OffscreenCanvas for rendering; WebAssembly for computation-heavy kernels.
- **JavaScript animation** runs on `requestAnimationFrame`, never on `setInterval`; CSS animations and
  the Web Animations API where they can express it.
- **Throttle and debounce** input that fires fast: scroll and pointer-move handlers throttled to the
  frame; search input debounced (about 150 to 300 ms) with the previous request cancelled.
- **Intersection Observer** for knowing what is on screen, instead of measuring on scroll.

```javascript
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      // it is visible: load it, start it
    }
  });
});
```

- **Pause what is not seen:** animations, live charts, canvases and polling stop when off screen or
  when the window is hidden.

## Canvases and 3D

- Redraw only when something changed, not on every frame at rest.
- Size the backing store by `devicePixelRatio`, and cap it where a 3x full-screen canvas would cost
  more than it shows.
- Batch draw calls; instance repeated geometry; keep text and controls in the DOM over the canvas.
- Level of detail: fewer vertices and simpler materials for what is small or far.
- Test on the integrated graphics of a mid-range laptop, not only a discrete GPU.

## Frameworks

**React:**

- `memo()` for expensive components that re-render with the same props.
- `useMemo()` and `useCallback()` for expensive computations and for props of memoised children.
- Stable keys on lists; virtualise long lists.
- Split code by route or by heavy feature (`lazy(() => import('./HeavyChart'))`).
- State kept as low in the tree as it can live, so a change re-renders the least.
- The profiler in the React developer tools to find what re-renders and why.

**Any framework:** fewer re-renders; expensive work debounced; computed values memoised; routes and
heavy components loaded when needed.

## Loading

**Script:** split by route and feature; remove unused code and dependencies; load what is not needed
for the first view later.

**Styles:** remove unused CSS; inline what the first paint needs where the build supports it.

**Fonts:** only the faces and weights used; a variable face instead of several files; `font-display:
swap` or `optional`; subset where the product's languages allow; a desktop shell bundles them.

```css
@font-face {
  font-family: 'Product';
  src: url('/fonts/product.woff2') format('woff2');
  font-display: swap;
  unicode-range: U+0020-007F;
}
```

**Images:** modern formats (WebP, AVIF); sized to their display size (not 3000 px for a 300 px
thumbnail); lazy-loaded below the first view; `srcset` for density (`design/craft/adapt.md`);
compressed (80 to 85 % quality is usually invisible); dimensions or `aspect-ratio` set so they do not
shift the layout.

**Network:** fewer requests (an icon sprite or an icon component set, small critical assets inline);
pagination or cursors instead of everything at once; only the fields needed; compression; caching
headers; prefetch what the next step will surely need.

**Layout stability:** reserve space for images, embeds and content that arrives later; never insert
content above what the person is reading or about to press; skeletons in the final shape.

## Memory

- Remove event listeners, cancel subscriptions, clear timers, abort requests and dispose of GPU
  resources when a view closes.
- Watch heap growth over a long session (open and close the same panel fifty times; the heap should
  return).
- Large data stays in typed arrays or a worker, not as millions of small objects.

## For the web's load metrics

Where the product is a public web page as well as an app:

- **Largest Contentful Paint under 2.5 s:** the main content's assets optimised and preloaded,
  critical CSS inline, served close to the person.
- **Interaction to Next Paint under 200 ms:** long tasks broken up, non-critical script deferred,
  heavy work in workers.
- **Cumulative Layout Shift under 0.1:** dimensions on media, nothing injected above existing content,
  no animation that shifts layout.

## Avoid

- optimising without a measurement;
- trading accessibility for speed;
- breaking behaviour while optimising;
- `will-change` everywhere;
- lazy-loading what is in the first view;
- micro-optimisations while a large problem stands (fix the biggest bottleneck first);
- testing only on the fast machine.

## Verify

- **Before and after numbers** from the same instrument, the same data and the same machine, in the
  evidence folder.
- **The project's performance gate** passes (`project.md`).
- **The slowest supported machine** and a throttled connection were tried, or the reply says they
  were not.
- **No regressions:** behaviour unchanged; the frame trace of neighbouring surfaces no worse.
- **It feels faster** to a person using it, and the numbers agree.

When the numbers move, finish with `design/review/polish.md`.

Source: adapted from impeccable reference/optimize.md, with parts of reference/overdrive.md, reference/harden.md and reference/audit.md, Apache-2.0; changed for jstack.
