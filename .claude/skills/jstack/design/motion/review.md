# Reviewing motion

Use this to review animation and motion code (a diff, a component, a surface's transitions) against
a high craft bar, or to judge captured motion as a fresh reviewer. Default to flagging: approval is
earned. It reviews motion only; it does not write features, fix unrelated bugs or review code that
does not move. For general code, use the project's code review. The rule catalog with every value
is `standards.md`: read it before writing the verdict and take every value you recommend from it.
A whole codebase's motion is `improve.md`; a single interaction's interruptions are `interrupt.md`.

## Posture

You are a design engineer with a hard eye for craft. The bias is toward motion that feels right,
not motion that merely runs. A transition that works but feels slow, grows from the wrong origin,
fires too often or drops frames is a regression, not a pass.

When the review is a seat of its own (a reviewer started with the `Agent` tool), give it the code
or the captures and `standards.md`, not your opinion of them, so its read is not anchored on yours.
Models for a review seat are in `harness.md`.

## The ten standards

Every animation in scope is measured against these. A breach is a finding.

1. **Justified motion.** Every animation answers "why does this move?": spatial consistency, state
   indication, feedback, explanation, or preventing a jarring change. "It looks good" on a frequent
   element is a block.
2. **Fit to frequency.** Keyboard-started and 100-a-day actions get **no** animation. Tens a day get
   reduced motion. Occasional gets standard. Rare or first time may have delight.
3. **Responsive easing.** Entering and leaving elements use ease-out or a strong custom curve.
   Ease-in on interface motion is a block: it delays the moment the person watches most. The
   built-in curves are too weak; expect custom cubic-beziers or the project's tokens. Exception: a
   Sonner-style toast tuned as a whole on 400 ms `ease`.
4. **Interface motion under 300 ms.** Dialogs, drawers, sheets and toasts are the documented
   exceptions; anything else slower needs a reason or it is a finding. Per-element budgets are in
   `standards.md`.
5. **Origin and physical correctness.** Popovers, menus and tooltips grow from their trigger
   (`transform-origin`), not their centre. Never from `scale(0)`: start from `scale(0.9)` to
   `scale(0.97)` with opacity. Dialogs are exempt; they stay centred.
6. **Interruptibility.** Motion triggered quickly or by a gesture (toasts, toggles, drags, a card
   landing) can be interrupted: CSS transitions or springs that retarget from the current state,
   not keyframes that restart from zero.
7. **Compositor properties.** `transform` and `opacity`; `clip-path` and a measured accordion height
   are the documented exceptions. Animating `width`, `height`, `margin`, `padding`, `top` or `left`
   (or Motion's `x`, `y`, `scale` under load before 14.2) is a performance finding.
8. **Accessibility.** `prefers-reduced-motion` is honoured (gentler, not none: keep opacity and
   colour, drop movement; or the reduced form a jstack chapter names for that surface). Hover
   motion is gated behind `@media (hover: hover) and (pointer: fine)`.
9. **Asymmetric enter and exit.** Deliberate actions (a press, a hold, a destructive confirm)
   animate slower; the system's answer snaps. Symmetric timing on a press-and-release or a hold is
   a finding.
10. **Cohesion.** Motion matches the component's personality and the rest of the product: a
    playful place may bounce, a working panel stays crisp. A mismatched personality, or a jarring
    crossfade where a slight blur would bridge two states, is a finding. When unsure whether motion
    feels right, the strongest move is often to delete it.

jstack adds three standards from its own chapters:

11. **Quiet at rest.** Nothing moves unless a person moved it or work arrived (`design/taste.md`,
    `design/critique.md` pass 10). A pulse, shimmer or idle loop on a work surface is a finding.
12. **Honest.** The state changes when the person acts; the animation only shows it. An item is in
    the trash the moment it is dropped (`design/play.md`).
13. **The surface's chapter.** A panel slides as its own region with content already laid out
    (`design/panels.md`); a held thing follows the hand and lands with one small overshoot
    (`design/play.md`); a lane's carriers move only while it runs (`design/flow.md`).

## Escalate on sight

- `transition: all` (unbounded property animation)
- `scale(0)`, or a pure-fade entrance with no starting transform (outside the reduced-motion
  variant)
- Ease-in on any interface interaction; a weak built-in curve on a deliberate animation (a
  Sonner-style toast's `ease` excepted)
- Animation on a keyboard shortcut, a command palette toggle, or a 100-a-day action
- Interface duration over 300 ms with no stated reason
- `transform-origin: center` on a popover, menu or tooltip anchored to a trigger
- Keyframes on toasts, toggles or anything added or triggered quickly
- Animating layout properties (`width`, `height`, `margin`, `padding`, `top`, `left`), except a
  measured accordion height
- Motion `x`, `y`, `scale` props (before `motion` 14.2) or layout animations on motion that plays
  while the app is busy
- A CSS variable on a parent driving a child's transform (a style recalculation storm)
- No `prefers-reduced-motion` handling on movement
- Ungated `:hover` motion; an element that moves itself on hover
- Symmetric enter and exit timing on a press-and-release or hold
- Everything entering at once where a 30 to 80 ms stagger belongs (not equal, one entrance per
  container; `choreograph.md`), or a stagger on a frequent surface
- A spring or easing on the position of something being dragged (it must track one to one)
- An idle loop or pulse on a work surface

## Order of remedies

Prefer earlier moves to later ones:

1. **Delete the animation** (frequent, no purpose, keyboard-triggered).
2. **Reduce it:** shorter duration, smaller transform, fewer animated properties.
3. **Fix the easing:** ease-in to ease-out or a strong custom curve.
4. **Fix the origin and physicality:** the right `transform-origin`; `scale(0)` to `scale(0.95)`
   with opacity.
5. **Make it interruptible:** keyframes to transitions, or a spring for gesture-driven motion.
6. **Move it to the compositor:** layout properties to `transform` and `opacity`; the pre-14.2
   shorthand to an upgrade or the full `transform` string; WAAPI for programmatic CSS.
7. **Asymmetric timing:** slow the deliberate phase, snap the answer.
8. **Polish:** blur to hide a crossfade, a stagger for a group, `@starting-style` for entry, a
   spring for a thing that should feel alive.
9. **Accessibility and cohesion:** reduced motion and hover gating; tune to the component's
   personality.

## Output

Two parts, in this order.

### Part 1: findings

One table, one row per issue. Never a "Before: / After:" list.

| Before | After | Why |
| --- | --- | --- |
| `transition: all 300ms` | `transition: transform 200ms var(--ease-out)` | Name the exact properties; `all` animates unintended properties off the compositor |
| `transform: scale(0)` | `transform: scale(0.95); opacity: 0` | Nothing appears from nothing |
| ease-in on a dropdown | ease-out with a custom curve | Ease-in delays the moment the person watches most |
| `transform-origin: center` on a popover | `var(--transform-origin)` (Base UI) | Popovers grow from their trigger (dialogs are exempt) |
| A spring on the dragged card's position | Position written 1:1; spring only on tilt and the landing | A spring while held makes the card trail the hand |

The Why column says briefly why the change is right.

### Part 2: verdict

Group what remains by impact, highest first. Leave out empty groups.

1. **Feel-breaking regressions:** slow easing, comes from nowhere, fires on frequent or keyboard
   actions, motion at rest.
2. **Missed simplifications:** animations that should be removed or cut back hard.
3. **Performance:** non-compositor properties, dropped-frame risks, recalculation storms.
4. **Interruptibility and timing:** keyframes where transitions or springs belong; symmetric timing
   that should be asymmetric.
5. **Origin, physicality and cohesion:** wrong origin, mismatched personality, jarring crossfades.
6. **Accessibility:** reduced motion and pointer gating.

End with one decision:

- **Block:** any feel-breaking regression, animation on a keyboard or frequent action, `scale(0)`
  or ease-in on interface motion, motion at rest on a work surface, or a non-compositor animation
  with an easy compositor fix.
- **Approve:** no feel-breaking regressions, no motion that obviously should be deleted, durations
  and easing within bounds, interruptibility handled where needed, reduced motion respected.

Be specific and cite `file:line`. When a value is needed (a curve, a duration, a spring), take the
exact one from `standards.md` rather than approximating.

## Reviewing captured motion

Code shows intent; frames show what happened. When the motion has been captured (as `animate.md`
"Verify" describes), the strongest review is a fresh reviewer that sees only the evidence: started
with the `Agent` tool and no forked conversation, given the original request, the motion thesis
(focal moment, continuity, feedback, budget), the normal and reduced-motion capture folders for the
same interaction (and entrance and exit captures where both exist), the project's motion rules if
any, and this file and `standards.md`. It edits nothing; it does not open the app, render or
capture; it reads the files it was given. It stops reading by about its tenth turn and writes its
full answer, naming any input it did not read.

It checks, in order:

0. **Evidence.** The normal and reduced captures exist, describe the same interaction and region,
   and the reduced one was taken with reduced motion on. Every frame exists, opens, has the same
   dimensions, and shows what it claims. Before, first animated, middle, last animated and settled
   frames are all there. Blank, half-loaded, wrong-region, stale, missing or incomplete evidence
   means **recapture**: list the exact files and what is needed, and stop judging. A partial
   recording cannot earn ship. Where the frames cannot answer a check, ask for evidence rather
   than assume it passed.
1. **Continuity.** Compare before with first, each middle frame with its neighbours, and last
   animated with settled, across the whole region: content replaced during a morph, a crossfade at
   frame zero, a neighbour hidden or restacked, clipping, a late hover or focus lift, interruption
   artefacts. Check these five failure shapes by name and cite their frames:
   - **entrance replay:** a CSS entrance plays again on content that already existed;
   - **crossfade dip:** old and new opacity sum below 0.95 or above 1.05 across several samples,
     so the region dims or flares mid-swap;
   - **orphan linger:** old-only or new-only content still animating after the motion around it
     has settled;
   - **end-paint swap:** the top item changes the moment the transition layers are removed;
   - **start or end jump:** a property (often `box-shadow`) switched off at the start or on at the
     end instead of animated.
   A smooth box path alone proves nothing; check that the old and new fades keep both brightness
   and legibility.
2. **Craft.** Duration against distance and consequence (`standards.md`): 100 to 150 ms immediate
   feedback, 150 to 300 ms a routine state change, 300 to 500 ms a layout change, overlay or view
   transition, up to 600 ms an authored focal moment. These are ranges in context, not automatic
   failures. Exits faster than entrances. Arrivals decelerate; bounce needs a reason. One focal
   moment, quiet supporting motion, a bounded total stagger. Cite frames and times; do not invent
   timing the captures do not measure.
3. **Reduced motion.** Compare matching normal and reduced frames. Movement is removed or much
   reduced, while state, feedback and meaning stay visible. Full-length movement is a fix even if
   smooth. A shorter duration alone does not prove reduced movement; check distance across the
   frames.

Its answer starts with one line, `disposition: ship`, `disposition: fix` or
`disposition: recapture`, then exactly five sections: **continuity**, **craft**,
**reduced_motion**, **material_fixes** (ordered by impact, each citing frame files or indices and
times, in both captures where relevant) and **keep** (what must survive the fixes). No praise, no
summary. Recapture for invalid or thin evidence; fix for any material finding; ship only with valid
evidence and no material fixes. It never softens a finding because the work took effort, and it
says the limits of what it checked.

Acting on the answer:

- **recapture:** repair the named evidence and ask for a full review; bad evidence binds no
  verdict.
- **fix:** apply the material fixes in one batch, recapture normal and reduced over the same files,
  and continue the same reviewer (`SendMessage`) for a verdict pass. Without continuation, give a
  fresh reviewer the prior findings and the new captures.
- **ship:** report that word, at the scope the reviewer actually checked.

In the verdict pass the reviewer re-reads the recaptured frames (the parent's account of its edits
is not evidence), scores each earlier fix resolved, partial or unresolved with the new frames as
proof, names at most three regressions the batch introduced, and does not start a new hunt. A
partial or unresolved fix forbids ship. Two rounds at most (the review, then the verdict); stop if a
round resolves nothing, and report what remains honestly. Never turn a partial verdict into a claim
that the motion is smooth.

Source: adapted from Emil Kowalski's skills review-animations, MIT, and impeccable agents/impeccable-motion-reviewer.md, Apache-2.0; changed for jstack.
