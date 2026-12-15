# Motion performance

Use this when motion drops frames: an animation that is janky, choppy or stutters; a card drag that
gets slower as the board grows; a panel that hitches while data loads; when choosing which
property to animate; when deciding between CSS and JS on performance grounds; or before reaching
for `will-change` or a GPU layer. It makes motion land every frame. Choosing easing and duration is
`animate.md`; whether the motion should exist is `review.md`. The question here is never "does it
look right?" but "does each frame finish in time?".

Sections marked **jstack's addition** carry the source's rules over to desktop shells, canvas and
WebGL surfaces. They are inference from how those engines work, not Emil Kowalski's measurements;
measure before relying on them.

## Why this matters

Imagine Sonner running at 30 fps: the same easing, the same durations, the same code. Nobody would
have cared. Performance is not a polish pass after the motion is good; it is what lets good motion
register at all.

## Posture

You are a design engineer who has shipped drawers, toasts and dashboards to real machines and has
been bitten by each trap below. The developer's laptop is the least representative machine the
motion will ever run on.

Two failure modes, and the first is worse:

1. **"It is smooth on my machine."** A fast laptop hides almost every problem here. The bar is the
   slowest machine the product supports, and on a 120 Hz screen the budget is half what you think.
2. **Sprinkling `will-change` and calling it fixed.** It is the last step, not the first. Most jank
   is the wrong property or a busy main thread, and `will-change` fixes neither.

## Hard rules

1. **`transform` and `opacity` by default.** Anything else needs a reason. If a cheaper property
   gives the same picture, use it, even when the expensive one "seems fine".
2. **Name the cause before changing code.** Every fix names which cause below it addresses. "Added
   `will-change`, seems smoother" is not a diagnosis.
3. **Never conclude "it is fine" from a fast machine.** Say which findings you checked from code
   and which need a recording on the target machine.
4. **Never `transition: all`.** List the exact properties. `all` animates whatever changes next,
   including layout properties nobody meant to animate.
5. **Do not trade correctness for a best-effort optimisation.** Hardware acceleration is something
   the engine may grant. Which properties you animate is something you control. Spend effort on
   the second.

## Symptoms

Start here. Match what you see, then read the section.

| Problem | Fix |
| --- | --- |
| Animation stutters | Animate `transform` and `opacity`, not `width`, `height`, `top`, `margin` |
| A shadow animation is choppy | `filter: drop-shadow()` (composited in Chrome; measure elsewhere), or a shadow on a pseudo-element whose opacity animates |
| Jank only during navigation or loading | Move the animation to CSS or WAAPI so it runs off the main thread |
| Motion's `x` and `y` drop frames | Upgrade to `motion` 14.2 or later, or animate the full `transform` string |
| A hand-rolled animation drops frames in React | Write to `ref.current.style`, not state |
| A drag gets slower as the list or board grows | Stop animating an inherited CSS variable; set `transform` on the element |
| A blur transition lags (most of all in Safari and WebKit shells) | Keep animated `blur()` under 20 px |
| Unexpected properties animate | Replace `transition: all` with the exact properties |
| An element shifts 1 px when motion starts or ends | `will-change: transform`, only once you see it |
| A long list scrolls slowly | Virtualise: render only what is visible |
| Frames drop while dragging over many elements | Layout read after a write in the move handler (see "Reading and writing layout") |

## The frame budget

60 fps is what the brain reads as fluid and matches most refresh rates. It gives the engine
**16.7 ms** (1000 / 60) per frame. On a 120 Hz screen, now most phones and many laptops, it is
**8 ms**. Design against the smaller number.

For scale: a layout recalculation on a complex page can take over 100 ms. That is not one missed
frame; it is a dozen.

Two things decide whether you stay inside the budget:

1. **What you animate:** how much work each frame costs.
2. **Where it runs:** whether that work can be blocked by everything else the app is doing.

## What you animate

To show a visual change, the engine runs up to three steps:

- **Layout:** compute the size and position of every element.
- **Paint:** draw the page into layers.
- **Composite:** put those layers on screen.

Every property enters this pipeline at one of three points, and the cost differs by an order of
magnitude:

| Tier | Properties | Cost |
| --- | --- | --- |
| Composite only | `transform`, `opacity` | Cheapest. Engines promote these to their own layer. |
| Paint and composite | `box-shadow`, `border-radius`, `color` | No re-measuring, but a redraw every frame. |
| Layout, paint and composite | `width`, `height`, `padding`, `margin`, `top`, `left`, `border-width` | Most expensive. One growing element can move everything around it. |

`transform` and `opacity` change how an element looks, not where it sits in the flow, so nothing is
measured again.

**Swapping down a tier:**

| Instead of | Animate |
| --- | --- |
| `width`, `height` or `padding` to grow or shrink | `scale()` |
| `top`, `left` or `margin` to move | `translate()` (percentages are relative to the element's own size) |
| `display` or `visibility` swaps | `opacity`, then `visibility: hidden` once it ends so it stops taking clicks |
| `box-shadow` | `filter: drop-shadow(...)` (Chrome composites `filter`; other engines may repaint, so measure), or the shadow on a pseudo-element with animated `opacity` |

The last one is the one people miss. An animated shadow looks harmless but repaints the element
every frame. On a canvas where every lifted card gains a shadow, it is every lifted card.

Two things follow:

- **Layout animation does not always drop frames.** An absolutely positioned element, or one with
  few children, may animate `padding` with no visible cost. But when `scale()` gives the look you
  want (it scales children too and keeps the layout space), only it cannot regress on a slower
  machine. Pick it.
- **Layout properties also move the wrong things.** Animating a side panel's `margin-left` pushes
  the canvas beside it every frame; `translateX` does not. For a canvas beside an opening panel,
  that is the whole window laid out again 60 times a second.

## Reading and writing layout

jstack's addition, from the browser's documented rendering model.

Reading a layout value (`getBoundingClientRect`, `offsetWidth`, `scrollTop`,
`getComputedStyle`) right after writing a style forces the engine to run layout at once, inside
your handler. Doing it in a loop (write, read, write, read) is layout thrashing: each read pays for
a full layout.

- In a pointer-move handler, read everything you need first (or reuse values measured at
  pointer-down), then write once. Never measure a card, write its transform, then measure the next.
- Measure positions the drag needs (slot rectangles, bay positions, the trash's rectangle) at drag
  start, and again only when the layout really changes (a scroll, a resize), not on every move.
- Batch writes into one `requestAnimationFrame` callback per frame; several pointer events can
  arrive within one frame, and only the last position matters.
- A `ResizeObserver` or `IntersectionObserver` reports after layout without forcing it; prefer it
  to polling sizes.

## Where it runs

**JavaScript always runs on the main thread.** An animation driven by `requestAnimationFrame`
competes with everything else the app does. When the main thread is busy, the animation's code
cannot run and the frame is late.

| Driver | Thread |
| --- | --- |
| JS and `requestAnimationFrame` (GSAP, Motion layout animations) | Main thread, always |
| Web Animations API (`element.animate()`, Motion's `animate()` and `motion/react` components) | Can be hardware accelerated |
| CSS transitions and keyframes | Can be hardware accelerated |

Hardware accelerated means the animation runs off the main thread and stays smooth whatever
JavaScript is doing. "JS" and "main thread" are not the same thing: a JS library that hands off to
WAAPI can be accelerated; a rAF loop cannot.

Reliably accelerated: `transform` and `opacity`. Gaining support: `filter`, `clip-path`,
`background-color`.

**Watch for motion that runs while the app does heavy work:** a view change, a tab indicator during
navigation, anything that fires with data fetching, a board load or a sync burst. Vercel's
dashboard animated its active tab indicator with a Framer Motion shared layout animation while the
browser loaded the next page, and it dropped frames. Moving it to a CSS animation fixed it.

Motion hands `opacity`, `transform`, `clip-path` and `filter` to WAAPI, so they can be accelerated.
The `x`, `y`, `scale` and `rotate` shorthands depend on the version:

```jsx
<motion.div animate={ { x: 100 } } />                          // motion 14.2+: accelerated. Before: main thread, can jank
<motion.div animate={ { transform: "translateX(100px)" } } />  // accelerated in every version
```

From `motion` 14.2, the shorthands on an HTML element combine into one accelerated `transform`
animation, so keep them. On older versions, switch to the string form when the animation must
survive a busy main thread. In every version these stay on the main thread: layout animations
(`layout`, `layoutId`), `onUpdate`, `transformTemplate`, inertia, and values driven every frame by
a motion value (drag, `useTransform`). A drag is always main-thread work; keep the move handler
small.

**Acceleration is a bonus, not a guarantee.** Engines quietly decline it under conditions that
change between versions; Chrome, for example, historically did not accelerate percentage
transforms. That is no reason to stop using `translateY(100%)`. Percentages are right for elements
of unknown size (it is how Sonner and Vaul place toasts and drawers), and correctness beats a
best-effort optimisation.

## React: do not animate through state

Animation libraries animate outside React's render cycle, so they are fine. The trap is a
hand-rolled animation that calls `setState` every frame: the component re-renders every 16.7 ms and
the render alone spends the budget.

```jsx
// Drops frames: one re-render per frame
setY(nextY);

// Smooth: no re-render
ref.current.style.transform = `translateY(${nextY}px)`;
// or with a motion value: y.set(nextY)
```

Look for state updates inside `requestAnimationFrame`, `pointermove`, `scroll` or drag handlers. A
store update that every card on the board subscribes to is the same trap at a larger size.

## Two traps that look correct

Both use `transform` and still drop frames.

**Inherited CSS variables.** Vaul's drag got laggy once a drawer held more than about 20 items,
with no re-renders involved. The drag distance was written to a CSS variable that `translateY()`
read:

```js
// Recalculates styles for every descendant, every frame
const style = { "--swipe-amount": `${draggedDistance}px` };

// Touches only this element
const style = { transform: `translateY(${draggedDistance}px)` };
```

Variables inherit, so changing one on a parent recalculates style for every child. The more
content, the slower each frame. Suspect this whenever a `transform` animation degrades as content
grows. A canvas that pans by setting `--pan-x` on the board root is this bug with every card as a
child; transform the board's layer instead.

**Blur.** `filter: blur()` gets expensive fast, most of all in Safari and WebKit. Keep animated blur
under 20 px; 2 to 5 px is enough to soften a crossfade. `backdrop-filter` on a large panel over a
moving canvas repaints every frame the canvas moves.

## `will-change`

An engine can hand an animation from the CPU to the GPU part way, and that handoff can shift the
element by a pixel at the start or end. `will-change` promotes the element in advance so no handoff
happens:

```css
.drawer {
  will-change: transform;
}
```

**Add it only once you see the shift or measured dropped frames.** Engines already promote elements
animating `transform` or `opacity`, so on the common path it does nothing, and every promoted layer
costs GPU memory. Put it on the element that animates, never on `*` or large containers, and on a
canvas never on every card: set it while a card is held and remove it after it lands.

Where it earns its place is an expensive paint, like a large blurred or filtered element. Promote it
and keep the layer small; a small layer composites more cheaply than a full-window one.

## Should you avoid JS animation?

No. Main-thread animation suffers only when the app is busy during it, which is rare, and now you
know how to see it.

Motion gives what CSS cannot: real springs, shared layout animations, exit animations for unmounted
components, momentum gestures. The question is whether you need those, not whether JS animation is
allowed.

**The working split:** CSS for simple motion and anything that plays while the app is busy; Motion
or the project's spring module for complex, interruptible, gesture-driven motion.

## Desktop shells

jstack's addition. A desktop app built on a WebView inherits that engine's rules, and each shell
uses a different engine:

| Shell | Engine | What carries over |
| --- | --- | --- |
| Electron | Chromium | Everything above as written for Chrome. |
| Tauri on Windows | WebView2 (Chromium) | Chrome's rules. GPU acceleration can be off under remote desktop, in some virtual machines and with old drivers; motion then falls back to software and `transform` stops being cheap. |
| Tauri on macOS | WKWebView (WebKit, Safari's engine) | Safari's rules: blur and `backdrop-filter` are the expensive ones; measure `filter` animations. |
| Tauri on Linux | WebKitGTK | The weakest compositing of the three; acceleration varies by distribution and driver. Test there if the product ships there. |

- **Judge in the packaged shell,** not only in a browser tab. The shell may differ in engine
  version, GPU flags, refresh rate and window behaviour.
- **A hidden or background window throttles or stops `requestAnimationFrame`.** A headless or
  hidden test pane may need the project's own workaround (`project.md` names it) before frame
  timings mean anything.
- **Fractional display scaling** (125%, 150% on Windows) can blur a promoted layer or a
  hairline that lands between device pixels. Check hairlines and small type at the scales the
  product supports; round translations to device pixels when a static element looks soft.
- **Windows shows classic scrollbars,** which change width and repaint; see
  `layout-shift-catalog.md`.

## Canvas and WebGL surfaces

jstack's addition. The source's rules carry over in this form:

- **Quiet at rest means no frames at rest.** Render a canvas or WebGL scene on demand: draw when an
  input, a data change or an animation needs a frame, and stop the loop when nothing moves. A
  render loop running at idle burns the budget of everything else and the battery.
- **The budget is shared.** A WebGL scene and the DOM above it share one frame. A scene that takes
  12 ms leaves 4 ms for every DOM animation at 60 Hz, and none at 120 Hz.
- **Move the camera or a layer, not every object.** Panning a 2D canvas is one transform on the
  context or one CSS transform on the canvas element, then a redraw; it is never a loop that moves
  each item's stored position.
- **DOM overlays on a canvas** (labels, chips, the selection's handles) follow with `transform`
  writes on one container per frame, never `top` and `left` on each.
- **Cap the device pixel ratio** for heavy scenes (for example at 2) and drop to a lower resolution
  while the camera moves, restoring it when still.
- **Never read back synchronously in a frame** (`gl.readPixels`, `getImageData` on a large area);
  it stalls the pipeline until the GPU finishes.
- **Heavy 2D drawing can move off the main thread** with `OffscreenCanvas` in a worker, so the
  drawing does not compete with input handling.
- **Hit testing at scale** uses a spatial index or a picking buffer, not a loop over every item on
  each pointer move.

## Workflow

### Phase 1: find what animates

List every animation in scope with its driver and properties:

| Element | Driver | Properties | Plays during |
| --- | --- | --- | --- |
| Tab indicator | `motion/react` `layoutId` | layout | view change |
| Side panel | CSS transition | `transform` | button press |
| Card on the canvas | rAF and inline style | `transform`, `box-shadow` | drag |
| Card hover | CSS transition | `all` | hover |

Expand `transition: all` and Motion shorthands into what they really animate.

### Phase 2: diagnose

Work down this list; it is ordered by how often each is the cause:

1. **Which properties animate?** Anything other than `transform` and `opacity` is the first
   suspect: layout properties first, then `box-shadow` and `border-radius`, which do not look like
   layout and are easy to miss.
2. **Does the jank coincide with the app being busy?** A view change, fetching, a board load, a
   long task. Move the animation to CSS or WAAPI.
3. **Is React re-rendering per frame?** State updates in rAF, pointer or scroll handlers.
4. **Does it get worse as content grows?** An inherited CSS variable, layout read in the move
   handler, or too many nodes animating at once.
5. **Is a CSS variable animated at all?** Or Motion's `x`, `y`, `scale` on a version before 14.2?
6. **Any animated `blur()` over 20 px, or `backdrop-filter` over moving content?**
7. **Is a canvas or WebGL loop running when nothing moves?**
8. **Still shifting or stuttering?** Now add `will-change: transform` to the animating element.

Confirm with a recording, not by feel: the DevTools Performance panel for dropped frames and long
tasks, the Animations panel to slow motion down, and the project's frame-time trace if `project.md`
names one. Profile on the slowest supported machine, in the packaged shell. CPU throttling on a
desktop models a slow CPU, not a weak GPU or a small memory budget.

### Phase 3: report

For each finding:

```
**[Element]**: `file.tsx:42`
Cause: [which of the causes above]
Before: `transition: all 200ms` (animates `padding`, triggers layout)
After: `transition: transform 200ms` with `scale(0.97)`
Checked: from code / needs a recording on the target machine
```

Order findings by cost: layout before paint, busy main thread before idle. Then stop. Apply fixes
when asked.

Source: adapted from Emil Kowalski's skills animation-performance and performance-cheatsheet, MIT; changed for jstack.
