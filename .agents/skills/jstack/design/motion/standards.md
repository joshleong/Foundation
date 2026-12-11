# Motion standards

Use this as the value sheet behind `review.md`, `improve.md`, `audit.md` and `animate.md`: the exact
curves, durations, spring settings and rules to cite in findings and plans instead of
approximating. A project's own motion tokens take precedence over the defaults here; a value missing
from them is added as a token named for its role.

## Should it animate? (frequency)

| Frequency | Decision |
| --- | --- |
| 100 or more times a day (keyboard shortcuts, the command palette, tool switches, selection) | No animation. Ever. |
| Tens of times a day (hover, list and table navigation) | Remove or cut back hard |
| Occasional (dialogs, panels, drawers, toasts) | Standard animation |
| Rare or first time (onboarding, a finished long run, an empty board) | May add delight (one per surface, `design/play.md`) |

**Never animate keyboard-started actions.** They repeat hundreds of times a day; animation makes
them feel slow and disconnected. A launcher with no open or close animation is right for something
used hundreds of times a day.

Valid purposes: spatial consistency, state indication, explanation, feedback, preventing a jarring
change. "It looks good" on a frequent element is not a purpose.

## Easing

Decision order:

- Entering or leaving: **ease-out** (starts fast, feels responsive)
- Moving or morphing on screen: **ease-in-out**
- Hover or colour change: **ease**
- Constant motion (progress, a flowing dash): **linear**
- Otherwise: **ease-out**

**Never ease-in on interface motion.** It starts slow, delaying the moment the person watches.
Ease-out at 200 ms feels faster than ease-in at 200 ms.

The built-in CSS curves are too weak. Use strong custom curves:

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);      /* strong ease-out for UI */
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);  /* strong ease-in-out for on-screen movement */
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);   /* iOS-like sheet curve, from Ionic */
```

Find other curves at easing.dev or easings.co; do not hand-roll one.

## Duration

| Element | Duration |
| --- | --- |
| Button press feedback | 100 to 160 ms |
| Tooltip, small popover | 125 to 200 ms |
| Dropdown, select, menu | 150 to 250 ms |
| Dialog, drawer, panel | 200 to 500 ms |
| Onboarding, explanation | Can be longer |

By distance and consequence, for motion the element table does not name:

| Duration | Typical use |
| --- | --- |
| 100 to 150 ms | immediate feedback |
| 150 to 300 ms | a routine state change |
| 300 to 500 ms | a layout change, an overlay, a view transition |
| up to 600 ms | an authored focal moment (a delight's cap before control returns, `design/play.md`) |

**Interface motion stays under 300 ms. Dialogs, drawers, sheets and toasts are the documented
exceptions** (dialogs and drawers up to 500 ms; a toast may use Sonner's 400 ms `ease`, see
"Cohesion"). Exits are faster than entrances. A 180 ms dropdown feels more responsive than a 400 ms
one. A faster spinner makes a load feel faster for the same real time. Instant tooltips after the
first (no delay, no animation) make a toolbar feel faster.

## Physicality

- **Never `scale(0)`.** Start from `scale(0.9)` to `scale(0.97)` with `opacity: 0`. Nothing in the
  real world appears from nothing.
- **Origin-aware popovers.** Grow from the trigger, not the centre:
  ```css
  .popover { transform-origin: var(--transform-origin); } /* Base UI */
  ```
  **Dialogs are exempt:** they appear centred in the window; keep `transform-origin: center`.
- **Press feedback.** `transform: scale(0.97)` on `:active`, with
  `transition: transform 160ms var(--ease-out)`. Subtle: 0.95 to 0.98. Any pressable thing.
- **Lift.** A held thing lifts one shadow step and a small scale up; the shadow's opacity animates,
  not `box-shadow` itself (`recipes.md`).
- **Hover moves a child, never the hovered element,** which stays the hit area.

## Springs

They feel natural because they simulate physics; no fixed duration, they settle by their
parameters. Use for: a drag with momentum, things that should feel alive, gestures that can be
interrupted, decorative pointer tracking.

```js
// Apple-style (easier to reason about), recommended
{ type: "spring", duration: 0.5, bounce: 0.2 }

// Physics (more control)
{ type: "spring", mass: 1, stiffness: 100, damping: 10 }
```

Apple's damping ratio and response:

| Interaction | Damping ratio | Response |
| --- | --- | --- |
| Default interface spring | 1.0 | 0.3 to 0.4 s |
| A flick or throw | about 0.8 | 0.3 to 0.4 s |
| Move or reposition | 1.0 | 0.4 s |
| Rotation | 0.8 | 0.4 s |
| Drawer or sheet | 0.8 | 0.3 s |

Keep bounce subtle (0.1 to 0.3), and leave it out of most interface motion; keep it for drag to
dismiss, a thrown card, and the lively places `design/play.md` allows. Bounce only after a gesture
that carried momentum; none when a button closed the thing. Springs keep their velocity when
interrupted (keyframes restart from zero), so they suit gestures people may reverse.

Pointer tracking: interpolate with `useSpring` rather than tying the value straight to the pointer
(direct is mechanical, with no momentum). Only when the motion is decorative.

## Interruptibility

CSS **transitions** can be interrupted and retargeted part way; **keyframes** restart from zero. For
anything triggered quickly (toasts being added, toggles), transitions are smoother.

```css
/* Interruptible: good for dynamic UI */
.toast { transition: transform 400ms ease; }

/* Not interruptible: avoid for dynamic UI */
@keyframes slideIn { from { transform: translateY(100%); } to { transform: translateY(0); } }
```

Entry without JS: `@starting-style`.

```css
.toast {
  opacity: 1; transform: translateY(0);
  transition: opacity 400ms ease, transform 400ms ease;
  @starting-style { opacity: 0; transform: translateY(100%); }
}
```

Fallback: `useEffect(() => setMounted(true), [])` with a `data-mounted` attribute.

Animate from the value on screen, never from the last target. State changes on the press, not when
the animation ends. Never lock out input during a transition.

## Asymmetric timing

Slow where the person is deciding, fast where the system answers.

```css
.overlay { transition: clip-path 200ms var(--ease-out); }        /* release: fast */
.button:active .overlay { transition: clip-path 2s linear; }    /* press: slow, deliberate */
```

## Performance

- **Prefer `transform` and `opacity`:** they skip layout and paint and run on the GPU. `clip-path`
  and a measured accordion height are the documented exceptions. `padding`, `margin`, `height`,
  `width`, `top` and `left` trigger all three rendering steps.
- **Do not drive child transforms through a CSS variable on the parent:** it recalculates styles for
  every child. Set `transform` on the element.
  ```js
  element.style.setProperty('--swipe-amount', `${d}px`); // bad: recalculates every child
  element.style.transform = `translateY(${d}px)`;        // good: only this element
  ```
- **Motion's shorthands are accelerated from `motion` 14.2.** Before 14.2, `x`, `y` and `scale` run
  on the main thread through rAF and drop frames under load; upgrade or use the full transform
  string. Layout animations (`layout`, `layoutId`) run on the main thread in every version:
  ```jsx
  <motion.div animate={ { x: 100 } } />                          // motion 14.2+: hardware accelerated
  <motion.div animate={ { transform: "translateX(100px)" } } />  // hardware accelerated in every version
  ```
- **CSS animations beat JS under load:** they run off the main thread; rAF animations stutter while
  the app loads, scripts or paints. CSS for fixed motion, JS for dynamic and interruptible motion.
- **WAAPI** gives JS control at CSS performance (accelerated, interruptible, no library):
  ```js
  element.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }],
    { duration: 1000, fill: 'forwards', easing: 'cubic-bezier(0.77, 0, 0.175, 1)' });
  ```
- **Animated blur under 20 px;** 2 to 5 px is enough for a crossfade.
- **`will-change`** only once a 1 px shift or measured dropped frames show it is needed, on the
  animating element only.
- **No render loop at rest** on a canvas or WebGL surface. The rest is `performance.md`.

## Transforms and clip-path

- **`translate` percentages** are relative to the element's own size: `translateY(100%)` moves by
  its own height whatever its size (how Sonner and Vaul place toasts and drawers). Prefer them to
  fixed pixels.
- **`scale()` scales children too** (text, icons, content): a feature for press feedback. Never
  thicken a line with `scale()`; a scaled line grows past its ends (`design/taste.md`).
- **3D:** `rotateX` and `rotateY` with `transform-style: preserve-3d` for depth, orbit or flip
  without JS.
- **`clip-path: inset(t r b l)`** is a strong animation tool; each value eats in from its side.
  Uses: a reveal (`inset(0 0 100% 0)` to `inset(0 0 0 0)`), a hold-to-delete overlay, tab colour
  transitions (duplicate the list and clip the active copy), comparison sliders.

## Gestures and drag

- **Track one to one while held,** with the grab offset kept; no easing on position.
- **Dismiss by momentum:** do not require only a distance; compute velocity
  (`Math.abs(distance) / elapsedMs`) and dismiss above about 0.11. A flick is enough.
- **Project throws:** `current + (v / 1000) * d / (1 - d)` with `d` about 0.998, then snap to the
  point nearest the projection.
- **Hand off velocity** to the landing spring.
- **Damping at boundaries:** dragging past a natural edge moves less the further it goes.
- **Pointer capture** once dragging starts, so it continues when the pointer leaves the bounds.
- **One pointer only:** ignore extra touch points after the drag begins (`if (isDragging) return`).
- **Friction over hard stops:** allow over-drag with rising resistance, not an invisible wall.

## Hiding imperfect crossfades

When a crossfade shows two overlapping states despite tuned easing and duration, add a slight
`filter: blur(2px)` during the transition to blend them into one change. Keep blur under 20 px
(heavy blur is expensive, most of all in WebKit).

## Stagger

Stagger group entrances, 30 to 80 ms between items, the group under about 300 ms. Longer delays feel
slow. Never equal delays; one entrance per container; never on a frequent surface. Stagger is
decoration: it never blocks interaction. The rules are `choreograph.md`.

```css
.item { opacity: 0; transform: translateY(8px); animation: fadeIn 300ms var(--ease-out) forwards; }
.item:nth-child(2) { animation-delay: 50ms; }
.item:nth-child(3) { animation-delay: 90ms; }
@keyframes fadeIn { to { opacity: 1; transform: translateY(0); } }
```

## Accessibility

```css
@media (prefers-reduced-motion: reduce) {
  .element { animation: fade 0.2s ease; } /* keep opacity and colour, drop movement */
}
@keyframes fade { from { opacity: 0; } }
@media (hover: hover) and (pointer: fine) {
  .element:hover { transform: scale(1.05); } /* gate hover motion: touch fires false hovers */
}
```

```jsx
const reduce = useReducedMotion();
const closedX = reduce ? 0 : '-100%';
```

Reduced motion means fewer and gentler animations, not none: keep transitions that aid
understanding, remove movement and position changes. Where a jstack chapter names a surface's
reduced form, that is the standard: a panel's end state at once (`design/panels.md`), a delight's
fade and count (`design/play.md`), a filled bay instead of travelling carriers (`design/flow.md`).
Direct manipulation stays under reduced motion.

## Debugging (recommend in reviews when feel is uncertain)

- **Slow motion:** raise the duration 2 to 5 times or use the DevTools Animations panel. Check that
  colours crossfade cleanly, the easing does not stop abruptly, the `transform-origin` is right, and
  coordinated properties stay in step.
- **Frame by frame:** the DevTools Animations panel shows timing drift between coordinated
  properties; a capture from the project's tool shows the rest.
- **Real input** for gestures: the touch screen or pen if the product supports one, the packaged
  shell, a 120 Hz display.
- **Fresh eyes the next day:** what was invisible during the build shows later.

## Cohesion

Match motion to the component's personality: a playful place may bounce; a working panel is crisp
and fast. Sonner feels right partly because its easing, duration, look and even its name agree:
slightly slower, `ease` rather than ease-out, to feel elegant. The opacity and height of items
entering and leaving a list are trial and error; there is no formula; adjust until it feels right.
Sub-animations of one component share a timing family.

Source: adapted from Emil Kowalski's skills review-animations STANDARDS, MIT; changed for jstack.
