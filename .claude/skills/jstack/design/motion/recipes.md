# Animation recipes

Use this when the motion asked for matches one of the cases below: start from the recipe and adapt
it, rather than building from a blank file. Every recipe has already passed the gate in
`animate.md`; check that your case passes it too before copying one. The curves are the
`--ease-out`, `--ease-in-out` and `--ease-drawer` tokens from `animate.md`; where the project has
its own tokens, use those names instead.

## Button press

Any pressable thing. Instant proof that the interface heard the person.

```css
.button {
  transition: transform 160ms var(--ease-out);
}

.button:active {
  transform: scale(0.97);
}
```

`scale()` scales children too: the label and icon come with it, which is what makes it read as a
press. Keep it between 0.95 and 0.98.

No hover gating is needed here: `:active` is a real press on touch. Gate any `:hover` style
separately.

## Dropdown, popover, menu, select

It grows out of its trigger, not out of nothing.

```css
.popover {
  transform-origin: var(--transform-origin); /* Base UI supplies this */
  transition:
    opacity 200ms var(--ease-out),
    transform 200ms var(--ease-out);
}

.popover[data-starting-style],
.popover[data-ending-style] {
  opacity: 0;
  transform: scale(0.95);
}
```

The `transform-origin` is the point: the popover should look as if it came out of what was
pressed. A menu opened from the keyboard many times a day gets no animation at all (`principles.md`).

## Tooltip

The popover's shape, faster, with the detail most builds miss.

```css
.tooltip {
  transform-origin: var(--transform-origin);
  transition:
    transform 125ms var(--ease-out),
    opacity 125ms var(--ease-out);
}

.tooltip[data-starting-style],
.tooltip[data-ending-style] {
  opacity: 0;
  transform: scale(0.97);
}

/* Once one tooltip is open, its neighbours open at once */
.tooltip[data-instant] {
  transition-duration: 0ms;
}
```

The first delay stops tooltips firing by accident. After that, skipping both the delay and the
animation makes the whole toolbar feel faster.

## Dialog

The one overlay that stays centred.

```css
.dialog {
  transform-origin: center; /* exempt: not anchored to a trigger */
  transition:
    opacity 250ms var(--ease-out),
    transform 250ms var(--ease-out);
}

.dialog[data-starting-style],
.dialog[data-ending-style] {
  opacity: 0;
  transform: scale(0.96);
}

.backdrop {
  transition: opacity 250ms var(--ease-out);
}
```

Animate the backdrop's opacity with it so the two read as one surface. Once the dialog starts
closing, the backdrop takes `pointer-events: none` so a click behind it lands (`interrupt.md`).

## Panel sliding in

A side panel or inspector that opens beside the canvas. `design/panels.md` governs it: the panel
slides as its own region on the shared clock with its content already laid out, nothing
cross-fades through other content, and with reduced motion it reaches its end state at once.

```css
.panel {
  transform: translateX(0);
  transition: transform 240ms var(--ease-out);
}

.panel[data-closed] {
  transform: translateX(100%); /* its own width, whatever its content */
}

@media (prefers-reduced-motion: reduce) {
  .panel { transition: none; }
}
```

- A panel that floats over the canvas moves with `transform` only; the canvas does not reflow
  under it.
- A panel that pushes the canvas aside changes layout once. Resize the canvas region at the end
  state, or move it with a transform for the duration and commit the layout once it settles. Never
  animate the panel's `width` or the canvas's `margin` every frame (`performance.md`).
- It leaves along the path it came: in from the right, out to the right.
- A full-height sheet pinned to a window edge may use `--ease-drawer` over 500 ms; a small floating
  panel stays near 200 ms (`gestures.md`).

## Drawer or sheet

```css
.drawer {
  transform: translateY(0);
  transition: transform 500ms var(--ease-drawer);
}

.drawer[data-closed] {
  transform: translateY(100%);
}
```

This is how Vaul hides a drawer before animating it in. Add a drag and it becomes a gesture: see
"Drag to dismiss" below and `gestures.md`.

## Toast

```css
.toast {
  opacity: 1;
  transform: translateY(0);
  transition:
    opacity 400ms ease,
    transform 400ms ease;

  @starting-style {
    opacity: 0;
    transform: translateY(100%);
  }
}
```

- `ease` rather than ease-out, a little slower than the interface budget: Sonner reads as elegant
  partly because its motion is tuned to the component rather than the generic budget. Use this
  only when the toast component is tuned as a whole; otherwise ease-out at 200 to 250 ms.
- Without `@starting-style`, fall back to a mount flag:

```jsx
useEffect(() => { setMounted(true); }, []);
// <div data-mounted={mounted}>
```

- Toasts are fixed-position overlays; one never pushes the page (`layout-shift-catalog.md`).

When toasts stack and the list reflows, the opacity change has to work against the height change.
There is no formula for that pair: adjust until it feels right, then look again the next day.

## Accordion or collapse

```css
.content {
  overflow: hidden;
  transition:
    height 200ms var(--ease-out),
    opacity 200ms var(--ease-out);
}
```

Keep it short: this is one of the few animations that costs layout every frame, so a long one is
expensive as well as slow. Measure the content height in JS (or use a headless primitive that
supplies it) rather than animating to `auto`. A fold the person opens many times a day in a tool
panel may be better with no animation at all.

## Table row

Rows are functional data seen all day. By `principles.md`, sorting, filtering, paging and selecting
rows do not animate. Two moments may:

- **A row the person just added or that another person changed** appears with a brief tone, not
  movement, so it is found without the table jumping:

```css
.row[data-fresh] {
  animation: fresh 900ms var(--ease-out);
}

@keyframes fresh {
  from { background-color: var(--row-fresh); } /* a token, the accent at low strength */
}
```

  Keyframes are acceptable here: it plays once, cannot be reversed, and nothing triggers it twice
  in a second. Under reduced motion it stays: it is a colour change that carries meaning.

- **A row the person removed** leaves its space at once while it fades, so the rows below close
  the gap during the fade, not after it (`choreograph.md`, "Together"). If the row went to a place
  (the trash, the archive), the place reacts once (`design/play.md`).

Hover on rows is a tone step only, never a transform: a pointer sweeps across rows constantly.

## Group entrance with a stagger

For a list or a grid the person sees occasionally (the first open of a workspace, a set of results
from a long run), never for a list they move through all day. Follow `choreograph.md`: one
entrance per container, delays that are not all equal.

```css
.item {
  opacity: 0;
  transform: translateY(8px);
  animation: fadeIn 300ms var(--ease-out) forwards;
}

.item:nth-child(2) { animation-delay: 50ms; }
.item:nth-child(3) { animation-delay: 90ms; }
.item:nth-child(4) { animation-delay: 120ms; }

@keyframes fadeIn {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
```

A stagger is decoration: it never blocks interaction while it plays.

## Hold to confirm

For a destructive action where a plain click is too easy to fire by accident (emptying the trash,
deleting for good).

```css
.overlay {
  clip-path: inset(0 100% 0 0);
  transition: clip-path 200ms var(--ease-out); /* release: snappy */
}

.button:active .overlay {
  clip-path: inset(0 0 0 0);
  transition: clip-path 2s linear;             /* press: slow and deliberate */
}

.button:active {
  transform: scale(0.97);
}
```

`linear` is right here: the fill shows time passing, and progress should not ease. A keyboard path
for the same action is a confirmation, not a hold.

## Tab indicator with a colour change

Timing separate colour transitions across a tab list never quite lands. Clip instead.

Duplicate the tab list. Style the copy as the active state: a different background and text
colour. Clip the copy so only the active tab shows, and animate the clip on change:

```css
.tabs-active-copy {
  clip-path: inset(0 60% 0 20%); /* set from the active tab's position */
  transition: clip-path 250ms var(--ease-in-out);
}
```

Text and background change together, exactly in step, because one element is being revealed
rather than two colours interpolated. Tabs switched by keyboard or many times a day switch at once.

## Reveal

For an onboarding step or a picture that arrives in a detail panel. Never on a working surface the
person visits daily.

```css
.reveal {
  clip-path: inset(0 0 100% 0);
  transition: clip-path 600ms var(--ease-in-out);
}

.reveal[data-visible] {
  clip-path: inset(0 0 0 0);
}
```

Trigger it with `IntersectionObserver`, or Motion's `useInView` with
`{ once: true, margin: "-100px" }`. Fire it once: replaying it every time it scrolls past is an
interface fighting its reader.

## A card picked up, dragged and dropped

The canvas's central gesture. `design/play.md` sets the feel (pressing presses, lifting lifts one
shadow step and a small scale, springs for anything held, one small overshoot on landing) and
`gestures.md` the rules. Position follows the pointer one to one; the weight lives in the
secondary values.

```js
// Plain DOM. The card's position is written as a transform; press and lift
// use the independent `scale` property so they compose with it.
let drag = null;

card.addEventListener('pointerdown', (e) => {
  if (drag) return;                       // a second finger never restarts the drag
  card.setPointerCapture(e.pointerId);
  const r = card.getBoundingClientRect();
  drag = {
    id: e.pointerId,
    grabX: e.clientX - r.left,            // keep the offset from where it was grabbed
    grabY: e.clientY - r.top,
    startX: e.clientX, startY: e.clientY,
    lifted: false,
    history: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }],
  };
  card.style.scale = '0.98';              // press: on pointer-down, not on release
});

card.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.lifted && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
  if (!drag.lifted) {
    drag.lifted = true;
    card.dataset.lifted = '';             // one shadow step, from CSS
    card.style.scale = '1.02';
  }
  const x = e.clientX - drag.grabX;
  const y = e.clientY - drag.grabY;
  card.style.transform = `translate(${x}px, ${y}px)`; // 1:1, no easing while held
  drag.history.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  if (drag.history.length > 5) drag.history.shift();
});

card.addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const v = velocityOf(drag.history);     // px/s, from the last few moves
  const slot = nearestSlot(project(v));   // choose the place from where the throw would rest
  settleWithSpring(card, slot, v);        // seeded with v; bounce only because a drag preceded it
  delete card.dataset.lifted;
  card.style.scale = '';
  drag = null;
});
```

```css
.card {
  transition: scale 120ms var(--ease-out);
}

/* The lifted shadow lives on a pseudo-element; animating its opacity is
   cheap, animating box-shadow repaints every frame */
.card::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: var(--shadow-lifted);
  opacity: 0;
  transition: opacity 120ms var(--ease-out);
  pointer-events: none;
}

.card[data-lifted]::after {
  opacity: 1;
}
```

With Motion the same card is a few props; the landing spring takes the release velocity:

```jsx
<motion.div
  drag
  dragMomentum={false}
  whileTap={ { scale: 0.98 } }
  whileDrag={ { scale: 1.02 } }
  onDragEnd={(e, info) => {
    const slot = nearestSlot(project(info.velocity));
    animate(x, slot.x, { type: 'spring', duration: 0.4, bounce: 0.2, velocity: info.velocity.x });
    animate(y, slot.y, { type: 'spring', duration: 0.4, bounce: 0.2, velocity: info.velocity.y });
  } }
  style={ { x, y } }
/>
```

`project`, `nearestSlot` and the velocity history are in `gestures.md`. Two springs, one per axis,
so a diagonal throw stays in step. A drop onto a place (the trash) lands inside the place, and the
place reacts once (`design/play.md`). Under reduced motion the card still follows the pointer; it
lands with a short opacity and position change instead of a bouncing spring.

## A wire being drawn

A person drags from a bay to draw a lane; `design/flow.md` governs how the lane looks and where it
may run.

- **While the pointer is down,** the loose end is the pointer: redraw the path from the bay to the
  pointer on each move, with no easing. Bays that can take the wire open and the rest close flat
  (`design/flow.md`); that change is a 120 ms tone and size step, not a spring.
- **Dropped on a bay,** the end snaps to the bay's axis at once; the routing settles in one frame.
  A snap that animates the end across the last few pixels reads as lag.
- **Dropped on nothing,** the loose end returns to its bay quickly (a spring with no bounce, about
  200 ms perceived) or the wire fades out in 150 ms. A slow return feels like the interface
  arguing.
- **Drawn by someone else** (an agent or another person adds the lane), it may draw itself in once
  as a line drawing so the change is noticed:

```css
.wire-new path {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: draw 300ms var(--ease-in-out) forwards;
}

@keyframes draw {
  to { stroke-dashoffset: 0; }
}
```

  With `pathLength="1"` on the path, the dash values are round numbers whatever its length. Under
  reduced motion the lane appears at full strength at once.

## Drag to dismiss

The gesture recipe. Springs, not durations, because the person can reverse part way.

```js
// Dismiss on a flick, not only on distance
const timeTaken = Date.now() - dragStartTime.current;
const velocity = Math.abs(swipeAmount) / timeTaken;

if (Math.abs(swipeAmount) >= SWIPE_THRESHOLD || velocity > 0.11) {
  dismiss();
}
```

```js
// Write transform on the dragged element itself.
// A CSS variable on the parent recalculates styles for every child.
element.style.transform = `translateY(${distance}px)`;
```

Four details separate a good drag from a bad one:

- **Pointer capture** once the drag starts, so it carries on when the pointer leaves the element.
- **One pointer only:** `if (isDragging) return` on a new pointer, or switching fingers part way
  makes the element jump.
- **Damping past the edge:** dragging beyond a natural edge moves the element less the further it
  goes. Real things slow before they stop.
- **Friction, not a wall:** allow the over-drag with rising resistance instead of refusing it.

Settle with a spring so an interrupted drag keeps its velocity:

```js
{ type: "spring", duration: 0.5, bounce: 0.2 }
```

## Hiding a crossfade that will not settle

When two states overlap visibly during a transition and no easing or duration fixes it, blur the
seam:

```css
.content {
  transition:
    filter 200ms ease,
    opacity 200ms ease;
}

.content.transitioning {
  filter: blur(2px);
  opacity: 0.7;
}
```

Without the blur the eye sees two objects swapping; with it, one transformation. Keep blur under
20 px; heavy blur is expensive, most of all in Safari and WebKit shells.

## Programmatic, without a library

When the motion needs JS control but not a dependency, WAAPI gives CSS-grade performance:

```js
element.animate(
  [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }],
  { duration: 1000, fill: 'forwards', easing: 'cubic-bezier(0.77, 0, 0.175, 1)' }
);
```

Hardware accelerated, interruptible, no bundle cost.

Source: adapted from Emil Kowalski's skills animate RECIPES, MIT; changed for jstack.
