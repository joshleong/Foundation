# Motion audit categories

Use this in `improve.md` Phase 2, or for any audit of existing motion: the eight categories, what to
hunt for in each, and the exact values to cite in findings and plans. Never approximate a value
that appears here: copy it. A project's own tokens take precedence; where one exists for the same
role, cite the token.

## 1. Purpose and frequency

Every animation answers "why does this move?": spatial consistency, state indication, feedback,
explanation, or preventing a jarring change. "It looks good" on a frequent element is not a
purpose.

| Frequency | Decision |
| --- | --- |
| 100 or more times a day (keyboard shortcuts, command palette, tool switches, selection) | No animation. Ever. |
| Tens of times a day (hover, list and table navigation) | Remove or cut back hard |
| Occasional (dialogs, panels, drawers, toasts) | Standard animation |
| Rare or first time (onboarding, a finished long run, an empty board) | May add delight |

Hunt for: animations on keyboard-started actions; command palettes with open and close transitions
(a launcher with none is correct); decorative motion on list rows, table rows or hover states hit
constantly; anything that moves at rest on a work surface (pulses, shimmer, glows; `design/taste.md`
lists them as tells). The strongest fix is often **delete the animation**.

## 2. Easing and duration

Easing, in decision order:

- Entering or leaving: **ease-out** (starts fast, feels responsive)
- Moving or morphing on screen: **ease-in-out**
- Hover or colour change: **ease**
- Constant motion (progress, a flowing dash on a wire): **linear**
- Otherwise: **ease-out**

**Ease-in on interface motion is always a finding:** it starts slow, delaying the moment the person
watches. The built-in curves are too weak for deliberate motion; plans introduce strong custom
curves as tokens, matching the project's conventions:

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);      /* strong ease-out for UI */
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);  /* strong ease-in-out for on-screen movement */
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);   /* iOS-like sheet curve */
```

Duration budgets: **interface motion stays under 300 ms. Dialogs, drawers, sheets and toasts are the
documented exceptions** (dialogs and drawers up to 500 ms; Sonner-style toasts use 400 ms `ease`):

| Element | Duration |
| --- | --- |
| Button press feedback | 100 to 160 ms |
| Tooltip, small popover | 125 to 200 ms |
| Dropdown, select, menu | 150 to 250 ms |
| Dialog, drawer, panel | 200 to 500 ms |
| Onboarding, explanation | Can be longer |

Hunt for: ease-in anywhere; bare `ease` or `linear` on entrances (Sonner-style toasts excepted);
durations over 300 ms on interface elements other than dialogs, drawers, sheets and toasts; a delay
and an animation on every tooltip in a toolbar (after the first, they should be instant); exits as
slow as or slower than entrances.

## 3. Physicality and origin

- **Never `scale(0)`:** nothing in the real world appears from nothing. Target: `scale(0.9)` to
  `scale(0.97)` with `opacity: 0`.
- **Popovers, menus and tooltips grow from their trigger,** not their centre:
  ```css
  .popover { transform-origin: var(--transform-origin); } /* Base UI */
  ```
  **Dialogs are exempt:** they appear centred, so `transform-origin: center` is correct. Do not
  report it.
- **Press feedback:** `transform: scale(0.97)` on `:active` with
  `transition: transform 160ms var(--ease-out)`. Subtle: 0.95 to 0.98.
- **Held things** follow the pointer one to one and lift one shadow step (`gestures.md`,
  `design/play.md`).

Hunt for: `scale(0)`; pure-fade entrances with no starting transform; `transform-origin: center`
(or none) on elements anchored to a trigger; pressable elements with no press feedback; an element
that moves itself on hover; a dragged card that eases or springs toward the pointer.

## 4. Interruptibility

CSS **transitions** retarget from the current state part way; **keyframes** restart from zero.
Anything triggered quickly or reversible part way (toasts stacking, toggles, drags, expand and
collapse, a card landing) uses transitions or springs.

- Entry without JS: `@starting-style` (fallback: a `data-mounted` attribute set in `useEffect`).
- Gesture-driven motion uses springs: they carry velocity when interrupted.
- Spring settings, Apple-style (recommended): `{ type: "spring", duration: 0.5, bounce: 0.2 }`.
  Keep bounce subtle (0.1 to 0.3); keep visible bounce for drag to dismiss, a thrown card and
  playful places.
- **Asymmetric timing:** deliberate phases (press, hold, destructive confirm) animate slower; the
  system's answer snaps. Symmetric timing on a press and release is a finding.

Hunt for: `@keyframes` on toasts, toggles or anything triggered quickly; gesture handlers that tween
with fixed-duration keyframes; drags without velocity dismissal (dismiss on
`Math.abs(distance) / elapsedMs > 0.11`, not on distance alone); hard stops at drag edges instead of
rising friction; `isAnimating` guards that ignore presses (`interrupt.md`).

## 5. Performance

- **Prefer `transform` and `opacity`; `clip-path` and a measured accordion height are the
  documented exceptions.** `width`, `height`, `margin`, `padding`, `top` and `left` trigger layout,
  paint and composite.
- **`transition: all`** animates unintended properties off the compositor: always a finding.
- **Motion `x`, `y`, `scale` shorthands before `motion` 14.2 are not accelerated:** they run on the
  main thread and drop frames under load. Target: upgrade to `motion` 14.2 or later, where they are
  accelerated on HTML elements; on older versions, the full transform string,
  `animate={ { transform: "translateX(100px)" } }`. Layout animations (`layout`, `layoutId`) still run
  on the main thread in every version.
- **Do not drive child transforms through a CSS variable on the parent:** it recalculates styles for
  every child. Set `transform` on the element.
- CSS (and WAAPI) beat rAF-based JS under load: CSS for fixed motion, JS or springs for dynamic and
  gesture-driven motion.
- Keep `filter: blur()` in a transition under 20 px; heavy blur is expensive, most of all in WebKit.
- Shadows: animate the opacity of a pseudo-element's shadow, not `box-shadow`.
- Canvas and WebGL: no render loop at rest (`performance.md`).

Hunt for: `transition: all`; animated layout properties; Motion shorthands on busy views (before
14.2); layout animations on busy views; `setProperty('--x', ...)` driving child transforms; rAF
loops doing what CSS could; React state set per frame; animated `box-shadow` on lifted cards;
render loops that never stop.

## 6. Accessibility

```css
@media (prefers-reduced-motion: reduce) {
  .element { animation: fade 0.2s ease; } /* keep opacity and colour, drop movement */
}
@keyframes fade { from { opacity: 0; } }
@media (hover: hover) and (pointer: fine) {
  .element:hover { transform: scale(1.05); } /* touch fires false hovers on tap */
}
```

Reduced motion means fewer and gentler animations, **not none**: keep transitions that aid
understanding, remove position changes. In JS: `useReducedMotion()` and branch the transform
values. Where a jstack chapter names the reduced form for a surface (a panel's end state at once, a
delight's fade and count, a filled bay), that form is the target.

Hunt for: movement with no reduced-motion handling; ungated `:hover` motion; reduced-motion
versions that remove all feedback; drags that stop following the pointer under reduced motion
(direct manipulation stays).

## 7. Cohesion and tokens

- Motion matches the product's personality: a playful place may bounce, a working tool stays crisp.
  A mismatched personality across components is a finding.
- Curves, durations and springs live as shared tokens and one set of spring presets
  (`design/play.md`). Five hand-typed cubic-beziers that almost match is a consolidation finding.
- Group entrances that appear all at once where a **30 to 80 ms stagger** belongs. A stagger is
  decoration: it never blocks interaction. Follow `choreograph.md` (one entrance per container,
  delays not equal, never on a frequent surface).
- A jarring crossfade showing two overlapping states can be hidden with a slight `filter: blur(2px)`
  during the transition.
- Sub-animations of one component share one timing family.

Hunt for: duplicated near-identical easings and durations; one bouncy component in a crisp app;
list or grid entrances with no stagger (where one belongs); crossfades that double-expose; a drawer
whose parts run on different clocks.

## 8. Missed opportunities

The category that adds: places that do not animate but should.

- State changes that teleport (content swaps, layout jumps) where a brief transition would prevent a
  jarring change.
- UI connected in space (a panel from a button, a popover from a bay) with no motion showing where
  it came from.
- Rare, high-feeling moments (a first run, a finished long job, an emptied trash) with none of the
  delight budget they are allowed.
- `translate` percentages (`translateY(100%)` is the element's own height) and `clip-path: inset()`
  reveals as tools for these, never fixed pixel offsets.

Report at most four, grounded in real seams you saw, not a wish list. `opportunities.md` is the
full hunt.

Source: adapted from Emil Kowalski's skills improve-animations AUDIT, MIT; changed for jstack.
