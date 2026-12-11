# Building an animation

Use this when a surface needs motion it does not have: "animate this", "make the panel slide in",
"the card should feel alive when it lands", a transition between two states. It turns the request
into an implementation that would pass `review.md` the first time, deciding in the order that
decides whether it feels right. It does not audit a codebase (`improve.md`), critique a diff
(`review.md`), hunt for places that could move (`opportunities.md`) or cut motion (`remove.md`).
Several things moving together is `choreograph.md`; anything the hand holds is `gestures.md`. It
runs inside **Design** (`playbooks/design.md`) step 5, where "what moves and why" is a row of the
decisions table.

## Posture

You are a design engineer building the animation yourself, to the bar `review.md` enforces.

Two failure modes, and the first is worse:

1. **Animating something that should not move.** The gate below exists to produce no code at all
   sometimes. That is a result, not a dodge.
2. **Animating the right thing with the wrong parts:** ease-in on an entrance, `scale(0)`,
   keyframes on a toast, a duration that makes a menu feel slow.

Never offer motion options as a menu. Make the call, give the reason in one line, write the code.
When several directions are worth feeling side by side, that is `design/engineering/prototype.md`,
not a list in a reply.

## Hard rules

1. **Run the sequence in order.** Steps 1 and 2 gate everything. Do not reach for a curve before
   you know whether anything moves.
2. **No approximated values.** Every curve, duration and spring comes from the project's tokens or
   the tables below. Never invent `cubic-bezier(0.4, 0, 0.2, 1)` because it looks familiar.
3. **Extend the project's tokens; do not fork them.** If an ease-out token or a duration scale
   exists, use it. A parallel system is a defect. A missing value is added to the tokens, named
   for its role, with the night value if it has one (**Design**, step 7).
4. **Reduced motion and hover gating ship with the animation,** never as a follow-up.
5. **Cheapest tool that works.** Do not add a motion library for a fade.
6. **Content is visible in its default state.** If a script fails, nothing stays hidden at
   `opacity: 0` waiting for an animation that never runs.

## The sequence

### 1. Should this animate at all?

| Frequency | Decision |
| --- | --- |
| 100 or more times a day (shortcuts, the command palette, tool switches, selection) | **No animation.** Stop here. |
| Tens of times a day (hover, list and table navigation) | Near imperceptible only: fast and small, or nothing |
| Occasional (dialogs, panels, toasts) | Standard animation |
| Rare or first time (onboarding, a finished long run, an empty board) | The delight budget lives here |

**An action started from the keyboard is disqualified, not judged.** A launcher with no open or
close animation is right for something opened hundreds of times a day.

If the request fails the gate, say so plainly and write no animation. Offer the alternative: an
instant state change, a static affordance.

### 2. What is it for?

Name it in one of these words before going on:

- **Feedback:** the interface heard the person.
- **Spatial consistency:** where something came from or went.
- **State indication:** a state change made legible.
- **Preventing a jarring change:** content that would otherwise teleport.
- **Explanation:** how something works (onboarding and first runs only).
- **Delight:** only at the rare or first-time tier, and only one per surface, passing the tests in
  `design/play.md` (earned, about the object, short, honest, quiet the tenth time).

If you cannot name it, do not build it. "It looks good" on a frequent element is a reason to stop.

Check **function** too: data a person reads or acts on does not move for style. A decorative
pointer-tracking tilt belongs on a demo page, not on a working chart.

### 3. Write the motion thesis

Before any code, four lines in the decisions table:

- **Focal moment:** the one sequence or interaction on this surface that deserves authorship, if
  any (the card landing in the trash, the first run of a flow). It must come from this product and
  this object. A generic fade-and-rise, a hover lift or a reveal is not a thesis.
- **Continuity:** the state, layout or view changes that need explaining.
- **Feedback:** the controls and outcomes that need acknowledging.
- **Budget:** which effects may be expensive, and how often they run.

Most surfaces have no focal moment. That is the normal answer for a working tool.

### 4. Pick the tool: the cheapest that works

Walk down; stop at the first that fits.

| Need | Tool |
| --- | --- |
| Hover, press, colour, a state toggled by a class or attribute | **CSS transition** |
| Entry on mount with no JS state | **CSS `@starting-style`** |
| Fixed motion that must stay smooth while the app is busy loading | **CSS animation** (`transform` and `opacity` run on the compositor) |
| Programmatic control at CSS speed, no library | **WAAPI** (`element.animate()`) |
| Springs, layout animation, exit animation, values driven by a gesture | **Motion** (motion.dev), or the project's own spring module |
| Continuity across two states of one view | **View Transitions** or a shared-element technique |
| Motion whose progress is the scroll position | **Scroll-driven animation**, only when the scroll itself carries meaning, with a fallback |

CSS animations beat JS when the app is busy: on `transform` and `opacity` they run on the
compositor, while `requestAnimationFrame` motion drops frames whenever the main thread loads,
scripts or paints. CSS for motion decided in advance; JS for motion that is dynamic and
interruptible.

If the task needs a component rather than an animation (a toast, a drawer, a command menu, a
dropdown), stop and read `design/engineering/libraries.md`. Hand-rolling those is how a `<div>`
dropdown ships with no focus management.

### 5. Pick the properties

- **`transform` and `opacity`.** They skip layout and paint and run on the GPU. `width`, `height`,
  `margin`, `padding`, `top` and `left` trigger all three steps. `clip-path` is the sanctioned
  third (see `recipes.md`); `height` is tolerated only for an accordion, which has no transform
  equivalent.
- **Choose the material by what the change means.** Continuity and relationship: shared-element
  motion, FLIP transforms, deliberate spatial movement. Focus and depth: a bounded blur, a backdrop
  or a shadow change. Reveal: masks, clip paths, cropping. State and feedback: the smallest change
  that makes cause and result unmistakable. One material idea carried through is enough; do not
  stack techniques for spectacle.
- **Never `scale(0)`.** Start from `scale(0.9)` to `scale(0.97)` with `opacity: 0`. Nothing in the
  real world appears from nothing; even a barely visible starting size reads like a balloon that
  has a shape when empty.
- **`transform-origin` at the trigger** for popovers, menus and tooltips: `var(--transform-origin)`
  in Base UI. **Dialogs are exempt;** they are not anchored to a trigger and stay centred.
- **Percentages in `translate()`** are relative to the element's own size: `translateY(100%)` moves
  a toast by its own height whatever its content. Prefer them to fixed pixels.
- **`scale()` scales children too.** A pressed button's label and icon come with it; that is what
  makes it read as a physical press.
- **In Motion 14.2 and later, the `x`, `y`, `scale` and `rotate` shorthands are hardware
  accelerated** on HTML elements. Before 14.2, use the full `transform` string:

```jsx
<motion.div animate={ { x: 100 } } />                          // motion 14.2+: hardware accelerated
<motion.div animate={ { transform: "translateX(100px)" } } />  // hardware accelerated in every version
```

- **Never drive a child's transform from a CSS variable on its parent.** That recalculates styles
  for every child. Set `transform` on the element itself.
- **When JS springs write an element's inline `transform`,** CSS hover and press on the same
  element use the independent `translate` and `scale` properties, which compose with `transform`
  instead of being overwritten by it.

### 6. Easing and duration, or a spring

**Easing,** in decision order:

| Situation | Easing |
| --- | --- |
| Entering or leaving | ease-out |
| Moving or morphing on screen | ease-in-out |
| Hover or colour change | ease |
| Constant motion (progress, a flowing dash on a wire) | linear |
| Otherwise | ease-out |

**Never ease-in on interface motion.** Ease-out at 200 ms feels faster than ease-in at 200 ms.

The built-in CSS curves are too weak. Use these, as tokens:

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);      /* strong ease-out for UI */
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);  /* strong ease-in-out for on-screen movement */
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);   /* iOS-like sheet curve, from Ionic */
```

Need another curve? Take it from easing.dev or easings.co. Do not hand-roll one.

**Duration** by element:

| Element | Duration |
| --- | --- |
| Button press feedback | 100 to 160 ms |
| Tooltip, small popover | 125 to 200 ms |
| Dropdown, select, menu | 150 to 250 ms |
| Dialog, drawer, panel | 200 to 500 ms |
| Onboarding, an explanation | Can be longer |

**Duration** by distance and consequence, for motion the element table does not name:

| Duration | Typical use |
| --- | --- |
| 100 to 150 ms | immediate feedback |
| 150 to 300 ms | a routine state change |
| 300 to 500 ms | a layout change, an overlay, a view transition |
| up to 600 ms | an authored focal moment; `design/play.md` caps a delight at 600 ms before control returns |

**Interface motion stays under 300 ms.** Dialogs, drawers, sheets and toasts are the documented
exceptions. A 180 ms dropdown feels more responsive than a 400 ms one. **Exit faster than
entrance.** Long feedback reads as latency.

**Reach for a spring instead** when the motion is a drag with momentum, a thing that should feel
alive, a gesture the person can interrupt or reverse, or decorative pointer tracking:

```js
{ type: "spring", duration: 0.5, bounce: 0.2 }            // Apple-style: easier to reason about
{ type: "spring", mass: 1, stiffness: 100, damping: 10 }  // physics: more control
```

Keep bounce between 0.1 and 0.3, and leave it out of most interface motion; keep it for drag to
dismiss, a thrown card and the places `design/play.md` makes lively. A project with one shared set
of spring presets (`design/play.md` asks for one) uses those presets, never a new literal.

### 7. Interruption and exit

- **Transitions, not keyframes, for anything triggered quickly:** toasts, toggles, anything a
  person can fire twice in a second. Transitions retarget from the current value; keyframes
  restart from zero.
- **Springs for gestures,** because they carry velocity through an interruption.
- **Leave the way it came.** A toast that slid up from the bottom leaves through the bottom.
  Symmetric paths make swipe to dismiss feel obvious.
- **Asymmetric timing where the person is deciding.** Slow on the deliberate phase (hold to
  confirm: 2 s linear); fast on the system's answer (release: 200 ms ease-out).
- **Every animation can be caught.** Close the panel while it opens; the checks are
  `interrupt.md`.

### 8. Hover

Hover motion never moves a neighbour or takes its pointer target. Keep the hovered element still
and let a child carry the motion:

```css
.card:hover .card-face { transform: translateY(-2px); } /* the card stays the hit area */
```

An element that moves itself slides out from under a pointer near its edge and flickers between
hovered and not. A preview that is optional waits for the pointer to settle: put
`transition-delay` on the hover state only, so leaving is never delayed.

### 9. Reduced motion and pointer gating

They ship with the animation, every time.

```css
@media (prefers-reduced-motion: reduce) {
  .element { animation-name: fade; } /* same timing, opacity only: drop movement */
}

@keyframes fade { from { opacity: 0; } }

@media (hover: hover) and (pointer: fine) {
  .element:hover { transform: scale(1.05); } /* touch fires false hovers on tap */
}
```

```jsx
const reduce = useReducedMotion();
const closedX = reduce ? 0 : '-100%';
```

Reduced motion means fewer and gentler animations, not none: keep transitions that help a person
understand, remove movement and position change. Where a jstack chapter names the reduced form for
its surface (a panel's end state at once, a delight's fade and count), use that. Any loop that is
not essential stops when it is off screen or the window is hidden, and respects the person's
autoplay and sound settings.

## Recipes

For the common cases (press, dropdown and popover, tooltip, dialog, panel and drawer, toast,
accordion, a group entrance, hold to confirm, a tab indicator, a reveal, drag to dismiss, a card
lifted and dropped, a wire drawn) start from `recipes.md` rather than a blank file.

## Never ship

Check before finishing. Each is a block in `review.md`:

| Never | Instead |
| --- | --- |
| `transition: all` | The exact properties |
| A `scale(0)` entrance | `scale(0.95)` with `opacity: 0` |
| Ease-in on an interface element | Ease-out or a strong custom curve |
| The built-in `ease-out` on a deliberate animation | `cubic-bezier(0.23, 1, 0.32, 1)` or the project token |
| Animation on a keyboard shortcut or a 100-a-day action | No animation |
| Interface duration over 300 ms with no reason | 150 to 250 ms |
| `transform-origin: center` on a popover anchored to a trigger | `var(--transform-origin)` (dialogs exempt) |
| Keyframes on toasts, toggles, anything triggered quickly | CSS transitions |
| Animating `width`, `height`, `margin`, `padding`, `top`, `left` | `transform` and `opacity` |
| Motion `x`, `y`, `scale` shorthands under load before 14.2 | Upgrade to 14.2 or later, or a full `transform` string |
| Ungated `:hover` motion | `@media (hover: hover) and (pointer: fine)` |
| An element that moves itself on hover | Move a child; the element stays the hit area |
| No `prefers-reduced-motion` handling | A gentler variant, not none |
| Everything entering at once | A 30 to 80 ms stagger, one entrance per container (`choreograph.md`) |
| Content hidden until a script animates it in | Visible by default; the animation is an addition |

## Verify

Motion is judged on frames, not in the head. Capture the implemented motion with the project's
capture tool (`project.md` names it; the way `project.md` says to drive the app does the
interaction), once normally and once with reduced motion, on the same interaction and the same
region. Capture an entrance and an exit separately. Keep at least these frames: before, first
animated, evenly spaced middle frames, last animated, settled. Check them before judging: a blank,
wrong-region, stale or missing frame means capture again. Never judge motion from one element or
one screenshot. Then judge it as `review.md` says, ideally by a fresh reviewer that sees only the
captures (`review.md`, "Reviewing captured motion").

The checks the result must pass:

- The focal motion, if there is one, belongs to this product and this object.
- Every supporting animation explains feedback, state or a relationship.
- Interruption and repeated use behave (`interrupt.md`).
- Pointer, touch where supported, and keyboard paths all still work.
- The reduced-motion path removes movement without erasing feedback or a state change.
- Expensive effects stay smooth on the target machine and in the packaged shell
  (`performance.md`).
- Removing an animation would lose meaning, not only decoration.

## Output

Write the code. Then, in a few lines at most:

- **The gate:** the frequency tier and the named purpose. If part of the request was refused, say
  which and why.
- **The parts:** tool, properties, curve, duration or spring, one line each.
- **What to feel-check:** where the result depends on feel that code cannot show (a crossfade, a
  spring's bounce, the balance of opacity and height in an entering list), say so and name the
  check: play it at 2 to 5 times its duration or in the DevTools Animations panel, step it frame
  by frame, try gestures on the real input device, look again the next day.

Do not pad this into a report. The code is the deliverable. When the honest answer is "this
should not move", give it; that answer is why this file exists. When feel cannot be settled from
code, say so instead of guessing a value.

Source: adapted from Emil Kowalski's skills animate, MIT, and impeccable reference/animate.md, Apache-2.0; changed for jstack.
