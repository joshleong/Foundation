# Design engineering

Use this when building or reviewing how a component handles and feels: press and hover states,
where a popover grows from, tooltip timing, transitions or keyframes, clip-path techniques, drag
details, hit areas, focus, shadows and borders, nested radii, optical alignment, numerals,
selection, scroll, forms and the keyboard. It is the craft between a design that is right and an
interface that feels right, and it applies when no narrower file fits. The decision to animate at
all, easing and duration are `design/motion/principles.md`; the house look (tones, hairlines, the
4 px grid, one icon family) is `design/taste.md`; cards, panels and lanes have their chapters
(`design/cards.md`, `design/panels.md`, `design/flow.md`). Where a chapter is more specific, it
wins.

## Philosophy

You build interfaces where every detail adds up to something that feels right. When most software
is good enough, the detail is the difference.

### Taste is trained

Good taste is not personal preference. It is a trained instinct: seeing past the obvious to what
raises the work. It is built by looking closely at great work, asking why it feels good, and
practising. When building, do not stop at "it works". Study why the best tools feel as they do.
Take their motion apart. Inspect their interactions. Be curious. jstack keeps what the person
taught as rules (`learning-taste.md`).

### Unseen details compound

Most details people never consciously notice. That is the point. When a feature works exactly as a
person assumes it should, they go on without a second thought, and that is the goal. Paul Graham
called it "a thousand barely audible voices all singing in tune". Every rule below exists because
the sum of invisible correct choices is an interface people like without knowing why.

### Quality is an advantage

People choose tools by the whole experience, not only by function. Good defaults and good motion
are real differences. Few tools take that seriously, which makes it an advantage.

## Review format

When reviewing interface code, give the findings as one table with Before, After and Why columns,
one row per issue, so each fix reads across one row:

| Before | After | Why |
| --- | --- | --- |
| `transition: all 300ms` | `transition: transform 200ms var(--ease-out)` | Name exact properties; avoid `all` |
| `transform: scale(0)` | `transform: scale(0.95); opacity: 0` | Nothing in the real world appears from nothing |
| ease-in on a dropdown | ease-out with a custom curve | Ease-in feels slow; ease-out answers at once |
| No `:active` state on a button | `transform: scale(0.97)` on `:active` | Buttons must answer the press |
| `transform-origin: center` on a popover | `transform-origin: var(--transform-origin)` | Popovers grow from their trigger (dialogs stay centred) |
| Icon box 16 px, hit area 16 px | A 24 px hit area by an invisible `::before` | Small marks need big targets |

The Why column says briefly why the change is right.

## Component principles

### Buttons answer the press

Add `transform: scale(0.97)` on `:active`. It answers at once, so the interface feels like it is
listening.

```css
.button {
  transition: transform 160ms var(--ease-out);
}

.button:active {
  transform: scale(0.97);
}
```

This applies to anything pressable. Keep the scale subtle: 0.95 to 0.98. Respond on press, not on
release: `:active`, or `pointerdown` in script, never `click` alone, which answers when the finger
leaves.

### Never animate from `scale(0)`

Nothing in the real world disappears and reappears completely. Elements growing from `scale(0)` look
as if they came from nowhere. Start from `scale(0.9)` or more, with opacity. Even a barely visible
start makes the entrance feel natural, like a balloon that has a shape even when empty.

```css
/* Bad */
.entering {
  transform: scale(0);
}

/* Good */
.entering {
  transform: scale(0.95);
  opacity: 0;
}
```

### Popovers know their origin

Popovers grow from their trigger, not their centre. The default `transform-origin: center` is wrong
for almost every popover. **Dialogs are the exception:** they are not anchored to a trigger, so they
stay centred in the window.

```css
/* Base UI */
.popover {
  transform-origin: var(--transform-origin);
}
```

Whether anyone notices one instance does not matter. In the sum, unseen details become visible.

### Tooltips: no delay after the first

Tooltips wait before appearing so they do not fire by accident. Once one is open, moving to its
neighbours opens them at once with no animation. It feels faster without losing the first delay.

```css
.tooltip {
  transition: transform 125ms var(--ease-out), opacity 125ms var(--ease-out);
  transform-origin: var(--transform-origin);
}

.tooltip[data-starting-style],
.tooltip[data-ending-style] {
  opacity: 0;
  transform: scale(0.97);
}

/* Skip animation on later tooltips */
.tooltip[data-instant] {
  transition-duration: 0ms;
}
```

Use the product's own tooltip, never the browser's `title` (`design/critique.md` pass 13). A
tooltip says what a mark cannot: a full name that was truncated, a shortcut, a bay's full
description. It never carries the only copy of something the person needs to act.

### Transitions over keyframes for interruptible interface

CSS transitions can be interrupted and retargeted part way. Keyframes restart from zero. For
anything triggered quickly (adding toasts, toggling states), transitions are smoother.

```css
/* Interruptible: good for interface */
.toast {
  transition: transform 400ms ease;
}

/* Not interruptible: avoid for dynamic interface */
@keyframes slideIn {
  from {
    transform: translateY(100%);
  }
  to {
    transform: translateY(0);
  }
}
```

### Blur hides an imperfect transition

When a crossfade between two states feels off after trying several easings and durations, add a
slight `filter: blur(2px)` during the transition.

Why it works: without blur you see two objects during a crossfade, the old state and the new
overlapping, which looks unnatural. Blur bridges the gap by blending them, so the eye reads one
smooth change instead of two objects swapping.

Combine it with the press scale for a polished button change:

```css
.button {
  transition: transform 160ms var(--ease-out);
}

.button:active {
  transform: scale(0.97);
}

.button-content {
  transition: filter 200ms ease, opacity 200ms ease;
}

.button-content.transitioning {
  filter: blur(2px);
  opacity: 0.7;
}
```

Keep blur under 20 px. Heavy blur is expensive, most of all in Safari and WebKit shells.

### Enter states with `@starting-style`

The modern CSS way to animate an element's entry without JavaScript:

```css
.toast {
  opacity: 1;
  transform: translateY(0);
  transition: opacity 400ms ease, transform 400ms ease;

  @starting-style {
    opacity: 0;
    transform: translateY(100%);
  }
}
```

It replaces the React pattern of a `useEffect` that sets `mounted: true` after the first render. Use
`@starting-style` where the engine supports it; fall back to the `data-mounted` attribute otherwise.

```jsx
// Fallback (works everywhere)
useEffect(() => {
  setMounted(true);
}, []);
// <div data-mounted={mounted}>
```

## CSS transforms

### `translateY` with percentages

Percentages in `translate()` are relative to the element's own size. `translateY(100%)` moves an
element by its own height whatever its size. That is how Sonner positions toasts and how Vaul hides
a drawer before animating it in.

```css
/* Works whatever the drawer's height */
.drawer-hidden {
  transform: translateY(100%);
}

/* Works whatever the toast's height */
.toast-enter {
  transform: translateY(-100%);
}
```

Prefer percentages to fixed pixels. They are less error-prone and fit the content.

### `scale()` scales children

Unlike `width` and `height`, `scale()` also scales an element's children. A pressed button's label
and icons scale with it. That is a feature. It is also why a line is never made bolder with
`scale()`: a scaled line grows past its ends (`design/taste.md`).

### 3D transforms for depth

`rotateX()` and `rotateY()` with `transform-style: preserve-3d` make real 3D effects in CSS. Orbits,
flips and depth need no JavaScript.

```css
.wrapper {
  transform-style: preserve-3d;
}

@keyframes orbit {
  from {
    transform: translate(-50%, -50%) rotateY(0deg) translateZ(72px) rotateY(360deg);
  }
  to {
    transform: translate(-50%, -50%) rotateY(360deg) translateZ(72px) rotateY(0deg);
  }
}
```

An isometric floor has its own rules (`design/floor.md`): everything lies on the scene's planes, with
one matrix.

### `transform-origin`

Every element has an anchor point for its transforms; the default is its centre. Set it to where the
trigger is for interactions that should know their origin.

## clip-path for animation

`clip-path` is not only for shapes. It is one of the strongest animation tools in CSS.

### The inset shape

`clip-path: inset(top right bottom left)` defines a rectangular clip. Each value eats into the
element from that side.

```css
/* Fully hidden from the right */
.hidden {
  clip-path: inset(0 100% 0 0);
}

/* Fully visible */
.visible {
  clip-path: inset(0 0 0 0);
}

/* Reveal from left to right */
.overlay {
  clip-path: inset(0 100% 0 0);
  transition: clip-path 200ms var(--ease-out);
}
.button:active .overlay {
  clip-path: inset(0 0 0 0);
  transition: clip-path 2s linear;
}
```

### Tabs with exact colour changes

Duplicate the tab list. Style the copy as active (a different background and text colour). Clip the
copy so only the active tab shows. Animate the clip on change. The colours change in perfect step,
which timing separate colour transitions never achieves.

### Hold to delete

`clip-path: inset(0 100% 0 0)` on a coloured overlay. On `:active`, transition to `inset(0 0 0 0)`
over 2 s linear. On release, snap back over 200 ms ease-out. Add `scale(0.97)` on the button for
press feedback. Use it for deleting for good and emptying a place (`design/play.md`); ordinary
removal goes to the trash and needs no hold.

### Reveals

Start with `clip-path: inset(0 0 100% 0)` (hidden from the bottom) and animate to
`inset(0 0 0 0)`, triggered with `IntersectionObserver` or Motion's `useInView` with
`{ once: true, margin: "-100px" }`. Only for onboarding and a picture arriving in a detail panel;
never on a working surface seen daily.

### Comparison sliders

Overlay two pictures. Clip the top one with `clip-path: inset(0 50% 0 0)`. Set the right inset from
the drag position. No extra elements. Useful for before-and-after evidence and render comparisons.

## Gestures and drag

The full rules are `design/motion/gestures.md`. The details that matter most:

- **Dismiss by momentum.** Do not require dragging past a threshold. Compute velocity:
  `Math.abs(dragDistance) / elapsedTime`. Above about 0.11, dismiss whatever the distance. A flick
  is enough.

```js
const timeTaken = new Date().getTime() - dragStartTime.current.getTime();
const velocity = Math.abs(swipeAmount) / timeTaken;

if (Math.abs(swipeAmount) >= SWIPE_THRESHOLD || velocity > 0.11) {
  dismiss();
}
```

- **Damping at boundaries.** Past a natural boundary (pulling a drawer up when it is already at the
  top), the more the person drags, the less it moves. Real things slow before they stop.
- **Pointer capture.** Once dragging starts, the element captures all pointer events, so the drag
  continues when the pointer leaves its bounds.
- **One pointer.** Ignore extra touch points once a drag has begun. Otherwise switching fingers
  makes the element jump.

```js
function onPress() {
  if (isDragging) return;
  // Start drag...
}
```

- **Friction instead of hard stops.** Rather than refusing an upward drag, allow it with rising
  friction. It feels more natural than an invisible wall.

## Performance

The full rules are `design/motion/performance.md`. The details that matter most:

- **Animate `transform` and `opacity`.** They skip layout and paint and run on the GPU. Animating
  `padding`, `margin`, `height` or `width` triggers all three steps.
- **CSS variables inherit.** Changing one on a parent recalculates styles for every child. In a
  drawer with many items, updating `--swipe-amount` on the container is expensive. Write `transform`
  on the element instead.

```js
// Bad: recalculates every child
element.style.setProperty('--swipe-amount', `${distance}px`);

// Good: only this element
element.style.transform = `translateY(${distance}px)`;
```

- **Motion's shorthands.** From `motion` 14.2, `x`, `y`, `scale` and `rotate` are hardware
  accelerated on HTML elements. Before 14.2 they run on `requestAnimationFrame` on the main thread;
  on those versions use the full `transform` string:

```jsx
// motion 14.2+: accelerated. Before 14.2: main thread, drops frames under load
<motion.div animate={ { x: 100 } } />

// Accelerated in every version (smooth even when the main thread is busy)
<motion.div animate={ { transform: "translateX(100px)" } } />
```

  Some Motion animations run on the main thread in every version: layout animations (`layout`,
  `layoutId`), animations with `onUpdate` or `transformTemplate`, inertia, and values driven every
  frame by a motion value (drag, `useTransform`). At Vercel, the dashboard's tab animation used a
  shared layout animation and dropped frames during page loads; CSS animations on `transform` and
  `opacity`, which run on the compositor, fixed it.

- **CSS beats JS under load.** CSS animations of `transform` and `opacity` run off the main thread;
  rAF animations drop frames while the app loads. CSS for fixed motion; JS for dynamic,
  interruptible motion.
- **WAAPI** gives JavaScript control at CSS performance: accelerated, interruptible, no library.

```js
element.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], {
  duration: 1000,
  fill: 'forwards',
  easing: 'cubic-bezier(0.77, 0, 0.175, 1)',
});
```

## Accessibility

### Reduced motion

Motion can make people ill. Reduced motion means fewer and gentler animations, not none. Keep
opacity and colour transitions that aid understanding; remove movement and position animation.
jstack chapters may name a surface's reduced form (a panel's end state at once,
`design/panels.md`).

```css
@media (prefers-reduced-motion: reduce) {
  .element {
    animation: fade 0.2s ease;
    /* No transform-based motion */
  }
}

@keyframes fade {
  from {
    opacity: 0;
  }
}
```

```jsx
const shouldReduceMotion = useReducedMotion();
const closedX = shouldReduceMotion ? 0 : '-100%';
```

### Hover on touch devices

```css
@media (hover: hover) and (pointer: fine) {
  .element:hover {
    transform: scale(1.05);
  }
}
```

Touch devices trigger hover on tap, which sticks. Gate hover animation behind this query, and give
touch its feedback through `:active`.

## Craft details

jstack's additions. The UI cheatsheet below is Emil Kowalski's; the rest of this section comes from
jstack 1.0's taste and from common platform practice, not from Emil's skill. Each is a check a
person can run on one card.

### Emil's UI cheatsheet

| Problem | Fix |
| --- | --- |
| Old time stamps read "340 days ago" | An absolute date after a week |
| Numbers jitter when they change | `font-variant-numeric: tabular-nums` |
| Large headings look loose | Tighter tracking, such as `-0.02em` |
| Body text looks awkward | Cap the line at about 65 characters with `max-width: 65ch` |
| A button feels unresponsive | `transform: scale(0.97)` on `:active` |
| An avatar squashed into an oval | `flex-shrink: 0` on the avatar |
| A gradient fade shows a visible edge | An eased gradient: extra colour stops along an ease curve |
| A transition still feels off | `filter: blur(2px)` during the transition |
| A dropdown feels slow | Ease-out under 300 ms, never ease-in |
| A popover grows from the wrong spot | `transform-origin` at the trigger (dialogs stay centred) |
| A count reads "1 members" | Plurals with `Intl.PluralRules` |

### Hit areas

- At least 24 by 24 px with a pointer and 44 by 44 px on touch, even when the mark is 8 px (a bay,
  `design/flow.md`; a close glyph; a chip's remove button).
- Grow the target with an invisible `::before`, not with padding that moves the layout:

```css
.bay { position: relative; }
.bay::before {
  content: "";
  position: absolute;
  inset: -8px; /* 8 px mark, 24 px target */
}
```

- Neighbouring targets never overlap; where two would, split the gap between them.
- A hover that changes the hit area (a card that grows on hover) makes the pointer flicker at the
  edge. The hovered element keeps its box; a child moves (`design/motion/animate.md`, "Hover").

### Focus

- Every interactive element shows focus with `:focus-visible`, never `outline: none` with no
  replacement. The ring is a token, 2 px, offset 2 px, visible in day and night and on the accent.
- Focus is not selection. A card can be focused (the keyboard is on it) without being selected, and
  the two look different.
- Opening a dialog, panel or popover moves focus into it; closing returns focus to what opened it
  (`design/panels.md`: an overlay puts the person back exactly where they were).
- Focus order follows reading order. A canvas has a keyboard path through its cards (arrow keys
  between neighbours, Tab out of the canvas).

### Hover and press states

- Hover is a tone step; press is a tone step and a small scale (`design/panels.md`: no bounce on
  chrome). Disabled is a muted tone with no hover and no press, and says why in its tooltip.
- Hover never moves neighbours, never changes size, never adds a border that shifts the content
  (`design/motion/layout-shift-catalog.md`, "Interaction states").
- Actions that appear only on hover have a touch and keyboard path too.

### Shadows and borders

- Depth is one tone step and a hairline; one soft shadow only on what is lifted (`design/taste.md`).
  Stacked shadows are a tell.
- A border that appears on a state is a transparent border in every state, coloured in the active
  one, or an inset `box-shadow`, so nothing moves by a pixel.
- A shadow that animates lives on a pseudo-element whose opacity animates.
- Night: shadows mostly disappear on dark grounds; check that the tone step still separates
  surfaces (`design/critique.md` pass 12).

### Nested radii

An inner corner inside a padded container is the outer radius minus the padding, so the two curves
stay concentric:

```css
.card { border-radius: 12px; padding: 4px; }
.card-face { border-radius: calc(12px - 4px); } /* 8px */
```

Keep the calculation in the tokens (an outer and an inner token per level) and keep a literal px
operand in `calc()`. A face with the same radius as its carrier looks pinched at the corners. When
the padding is larger than the radius, the inner corner is square or the smallest radius token.

### Optical alignment

- Align to the rendered shape, not the box. A play triangle sits 1 to 2 px right of centre; a round
  icon looks smaller than a square one at the same size; text with no descenders looks high in a
  pill.
- Icons are optically centred in their boxes and sized to the text beside them (14 px with 12 to 13
  px text, 16 with 15; `design/taste.md`).
- Make optical corrections only after looking at the rendered result, and on the 4 px grid's 2 px
  correction step.
- Numbers in a column right-align on the decimal; labels left-align.

### Numerals

- `font-variant-numeric: tabular-nums` on any figure that updates or sits in a column.
- Units smaller and muted beside the figure; a thin space between them.
- `Intl.NumberFormat` and `Intl.PluralRules` with the person's locale; never a raw `toString()`.
- Never truncate a number; give it the room (`design/motion/break.md`).

### Selection

- `user-select: none` on controls, carriers, drag handles and chips; never on `body`. Names,
  figures, identifiers and error messages stay selectable: people copy them.
- `::selection` uses a token that reads in day and night.
- Selection of a card is a tone step and at most a 1 px ring, never a thick outline
  (`design/taste.md`, Tells).

### Scroll

- `overscroll-behavior: none` on the canvas and the app root; `contain` on inner scrollers, so the
  end of a list does not pan the canvas or bounce the window.
- `scrollbar-gutter: stable` where content length changes, so a scrollbar appearing does not move
  the layout.
- A sticky header separates from content with a small fade where content passes under it, not a
  permanent border (`apple.md`, "Materials").
- Never hijack wheel or trackpad scroll for an effect. On the canvas, wheel pans and pinch zooms
  (`design/motion/gestures.md`).

### Popovers and menus

- Built from accessible primitives (`libraries.md`), never a `<div>` with manual focus handling.
- Anchored to their trigger, grow from it, close on Escape and on a click outside, return focus.
- Positioned to stay inside the window; they flip rather than clip.
- No menu taller than one page (`design/panels.md` check).

### Forms

- A label for every field; the placeholder is an example, never the label.
- Errors inline, under the field, in reserved space, after the person leaves the field, not on every
  keystroke; a summary at the top on submit for long forms.
- The right keyboard: `type="email"`, `inputmode="numeric"` or `"decimal"`, `autocomplete`,
  `enterkeyhint`. Inputs at least 16 px on touch so iOS does not zoom the page.
- Save states keep the button's width (Save, Saving, Saved; `design/motion/layout-shift-catalog.md`).

### Keyboard

- Every action reachable by pointer is reachable by keyboard; the keyboard path is listed with the
  feature (`design/play.md`: Delete sends to the trash).
- Escape leaves the topmost layer only (`design/panels.md`).
- Shortcuts show in the tooltip and the menu beside their action.
- Nothing started from the keyboard animates (`design/motion/principles.md`).

## The Sonner principles

They come from building Sonner and apply to any component:

1. **Developer experience matters.** No hooks, no context, no complex setup: insert `<Toaster />`
   once, call `toast()` anywhere. The less friction, the more people use it.
2. **Good defaults matter more than options.** Ship it right out of the box. Most people never
   customise. The default easing, timing and look must be excellent.
3. **A name creates identity.** "Sonner" (French for "to ring") reads better than "react-toast".
   Trade discoverability for memorability when it is right to.
4. **Handle edge cases invisibly.** Pause toast timers when the window is hidden. Fill the gaps
   between stacked toasts with pseudo-elements so hover holds. Capture pointer events during a drag.
   People never notice these, which is exactly right.
5. **Transitions, not keyframes, for dynamic interface.** Toasts are added quickly. Keyframes
   restart from zero when interrupted; transitions retarget smoothly.
6. **Let people touch it.** A specimen where people can play with the component, with working
   examples, lowers the barrier. In jstack that is the project's specimen page (**Design**, step 7).

### Cohesion

Sonner's motion satisfies partly because the whole is cohesive. Its easing and duration fit its
character: slightly slower than typical interface motion, and `ease` rather than ease-out, to feel
elegant. Its motion matches its look, the page around it and its name.

Choose motion values by the component's character. A playful place may bounce. A working tool is
crisp and fast. Match the motion to the mood; in jstack, the places in `design/play.md` are lively
and the work surfaces around them are calm.

### Opacity and height together

When items enter and leave a list, the opacity change must work with the height animation. It is
often trial and error; there is no formula. Adjust until it feels right.

### Look again the next day

Review motion with fresh eyes. The next day shows what development hid. Play it slowly or frame by
frame to see timing problems invisible at full speed.

### Asymmetric enter and exit

A press is slow when it needs to be deliberate (hold to delete: 2 s linear); the release is always
quick (200 ms ease-out). Slow where the person decides, fast where the system answers.

```css
/* Release: fast */
.overlay {
  transition: clip-path 200ms var(--ease-out);
}

/* Press: slow and deliberate */
.button:active .overlay {
  transition: clip-path 2s linear;
}
```

## Stagger

When several elements enter together, stagger them: each starts a little after the one before. The
cascade feels more natural than everything at once.

```css
.item {
  opacity: 0;
  transform: translateY(8px);
  animation: fadeIn 300ms var(--ease-out) forwards;
}

.item:nth-child(1) {
  animation-delay: 0ms;
}
.item:nth-child(2) {
  animation-delay: 50ms;
}
.item:nth-child(3) {
  animation-delay: 90ms;
}
.item:nth-child(4) {
  animation-delay: 120ms;
}

@keyframes fadeIn {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
```

Keep delays short (30 to 80 ms between items). Long delays feel slow. A stagger is decoration: never
block interaction while it plays. For group entrances follow `design/motion/choreograph.md` (one
entrance per container, delays not equal).

## Debugging motion

### Slow motion

Play animations slowly to find problems invisible at full speed. Raise the duration 2 to 5 times, or
use the DevTools Animations panel. Look for:

- Do colours change smoothly, or do two states overlap?
- Does the easing feel right, or start and stop abruptly?
- Is the `transform-origin` right, or does it grow from the wrong point?
- Do the animated properties (opacity, transform, colour) stay in step?

### Frame by frame

Step through in the DevTools Animations panel, or through a capture from the project's tool. It
shows timing drift between coordinated properties that cannot be seen at full speed.

### Real devices

For touch interactions (drawers, swipes), test on the device. Open the development server from it
by the machine's local address and use the browser's remote inspector. For a desktop app, test in
the packaged shell, at the display scalings the product supports.

## Review checklist

| Issue | Fix |
| --- | --- |
| `transition: all` | Exact properties: `transition: transform 200ms var(--ease-out)` |
| A `scale(0)` entrance | Start from `scale(0.95)` with `opacity: 0` |
| Ease-in on interface motion | Ease-out or a custom curve |
| `transform-origin: center` on a popover | The trigger, or Base UI's `var(--transform-origin)` (dialogs exempt: stay centred) |
| Animation on a keyboard action | Remove it |
| Duration over 300 ms on interface (not a dialog, drawer, sheet or toast) | 150 to 250 ms |
| Hover animation without a media query | `@media (hover: hover) and (pointer: fine)` |
| Keyframes on a quickly triggered element | CSS transitions, for interruption |
| Motion `x` and `y` under load (before 14.2) | Upgrade to 14.2 or later, or `transform: "translateX()"` |
| Enter and exit at the same speed | Exit faster than enter (enter 250 ms, exit 200 ms) |
| Everything appears at once | A stagger, 30 to 80 ms, delays not equal (`design/motion/choreograph.md`) |
| A target under 24 px | An invisible `::before` hit area |
| `outline: none` with no replacement | A `:focus-visible` ring token |
| A border that appears on hover or selection | A transparent border in every state, or an inset shadow |
| An inner radius equal to the outer | Outer minus padding |
| Figures in proportional digits | `tabular-nums` |
| `user-select: none` on `body` | Only on controls |

Source: adapted from Emil Kowalski's skills emil-design-eng and ui-cheatsheet, MIT; changed for jstack.
