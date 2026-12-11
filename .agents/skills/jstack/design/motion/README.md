# Motion

Use this to find the right file in `design/motion/` for a motion job, and for the short rules that
hold everywhere. Everything that moves in a jstack product (a card picked up and dropped, a panel
sliding in, a popover, a table row, a wire being drawn, a toast) is decided by these files together
with the house chapters: `design/taste.md` ("quiet at rest, alive in use"), `design/play.md` (weight,
places and delight, the springs and the trash), `design/panels.md` (how panels and drawers move) and
`design/flow.md` (bays, lanes and carriers). Those chapters win where they are more specific; the
project's design document wins over all of them. Motion runs inside **Design**
(`playbooks/design.md`): step 5 writes "what moves and why", step 11 uses it with the keyboard and
reduced motion.

## Which file

| Job | File |
| --- | --- |
| Decide whether anything moves, and why; how motion should feel | `principles.md` |
| Put a name to an effect someone describes | `vocabulary.md` |
| Build one animation | `animate.md`, starting from `recipes.md` |
| Several things move on one event (stagger, a view swap, a card leaving) | `choreograph.md`, with `choreograph-recipes.md` |
| Anything held: drag, throw, swipe, resize, draw a wire, hold to confirm | `gestures.md` |
| Motion jumps, restarts or blocks when triggered again | `interrupt.md` |
| Motion drops frames, or a property choice | `performance.md` |
| Content moves when nobody moved it | `layout-shift.md`, with `layout-shift-catalog.md` |
| Review a diff's motion, or captured frames | `review.md`, values in `standards.md` |
| Audit a codebase's motion and plan fixes for workers | `improve.md`, with `audit.md` and `plan-template.md` |
| Find where motion belongs | `opportunities.md` |
| Cut motion that is not earning its place | `remove.md` |
| Feed a component the worst data and use it roughly | `break.md`, with `break-catalog.md` |

The craft around motion (press states, hit areas, focus, radii, numerals, forms) is
`design/engineering/design-engineering.md`; Apple's reasoning and materials are
`design/engineering/apple.md`; choosing by feel between several versions is
`design/engineering/prototype.md`; choosing a library is `design/engineering/libraries.md`; turning
the person's corrections into rules is `design/engineering/learning-taste.md`.

## The short rules

1. **Frequency decides first.** 100 times a day or started from the keyboard: no animation. Tens a
   day: near imperceptible or none. Occasional: standard. Rare: room for one delight.
2. **Name the purpose:** feedback, spatial consistency, state indication, preventing a jarring
   change, explanation. "It looks good" is not one.
3. **Nothing moves at rest.** Motion shows a hand acting or work moving.
4. **Ease-out to enter and leave, ease-in-out to move on screen, never ease-in.** Strong curves, as
   tokens: `cubic-bezier(0.23, 1, 0.32, 1)`, `cubic-bezier(0.77, 0, 0.175, 1)`,
   `cubic-bezier(0.32, 0.72, 0, 1)`.
5. **Under 300 ms,** except dialogs, drawers, sheets and toasts. Exits faster than entrances.
6. **`transform` and `opacity`.** Never `transition: all`. Never `scale(0)`. Popovers grow from their
   trigger; dialogs stay centred.
7. **Held things track one to one,** keep the grab offset, and land on a spring seeded with the
   release velocity. Bounce only after a throw.
8. **Everything can be caught and reversed.** Transitions or springs, never keyframes, on anything
   triggered quickly or touched. State changes on the press, not at the animation's end.
9. **Reduced motion keeps meaning and drops travel.** The surface's chapter names its reduced form.
10. **Judge on frames, on the target machine, in the packaged shell,** and again the next day.

### Interface cheatsheet

| Problem | Fix |
| --- | --- |
| Old time stamps read "340 days ago" | An absolute date after a week |
| Numbers jitter when they change | `font-variant-numeric: tabular-nums` |
| Large headings look loose | Tighter tracking, such as `-0.02em` |
| Body text looks awkward | Cap the line at about 65 characters, `max-width: 65ch` |
| A button feels unresponsive | `transform: scale(0.97)` on `:active` |
| An avatar squashed into an oval | `flex-shrink: 0` on the avatar |
| A gradient fade shows an edge | An eased gradient: extra colour stops along an ease curve |
| A transition still feels off | `filter: blur(2px)` during the transition |
| A dropdown feels slow | Ease-out under 300 ms, never ease-in |
| A popover grows from the wrong spot | `transform-origin` at the trigger (dialogs stay centred) |
| A count reads "1 members" | Plurals with `Intl.PluralRules` |

### Performance cheatsheet

| Problem | Fix |
| --- | --- |
| Animation stutters | Animate `transform` and `opacity`, not `width` or `top` |
| A long list scrolls slowly | Virtualise: render only what is visible |
| Blur causes jank | Keep animated `blur()` under 20 px |
| Motion's `x` and `y` drop frames | Upgrade to `motion` 14.2 or later, or use a `transform` string |
| Unintended properties animate | No `transition: all`; list the exact properties |
| React re-renders every frame | Write to `ref.current.style`, not state |
| An element shifts 1 px as motion starts | `will-change: transform`, only once you see it |
| A drag slows as the board grows | Write `transform` on the element, not a CSS variable on the parent |
| A canvas costs frames while idle | Render on demand; no loop at rest |

Source: adapted from Emil Kowalski's skills ui-cheatsheet and performance-cheatsheet, MIT; changed for jstack.
