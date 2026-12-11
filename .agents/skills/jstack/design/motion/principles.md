# Motion principles

Read this before deciding whether anything moves, and before any other file in `design/motion/`.
It holds the reasons the rest of the folder relies on: when to animate and when not, how often a
person will see it, what it is for, and how a moving thing should feel under the hand. The house
taste for weight, places and delight is `design/play.md`; the panel rules are `design/panels.md`;
how a wire and its carriers move is `design/flow.md`. Those chapters outrank this one where they
are more specific, and the project's design document outranks all of them.

## Why motion is worth the care

- **Taste is trained.** Good motion is not a preference. It is an instinct built by studying work
  that feels right, asking why it does, and reproducing it. When something moves well in another
  tool, slow it down, step through it frame by frame and name what it does.
- **Unseen details compound.** Most people never notice a popover that grows from its trigger or a
  card that keeps its speed when dropped. They notice the product feels right. Every rule in this
  folder exists because the sum of many invisible correct choices is what a person feels.
- **Quality is an advantage.** People choose tools by how the whole thing feels, not only by what it
  does. Good defaults and good motion are a real difference between two tools that do the same job.

## The four questions, in order

Answer them before writing any motion. The first two decide whether there is any code at all.

### 1. Should this animate at all?

Ask how often a person will see it.

| Frequency | Decision |
| --- | --- |
| 100 or more times a day (keyboard shortcuts, the command palette, switching tools, selecting a card) | No animation. Ever. |
| Tens of times a day (hover, moving through a list or a table, opening a frequent menu) | Remove it, or make it near imperceptible: fast and small |
| Occasional (a dialog, a panel, a toast, a settings sheet) | Standard animation |
| Rare or first time (onboarding, a first run, a finished long job, an empty board) | Room for delight |

**Never animate an action started from the keyboard.** It is repeated hundreds of times a day, and
motion makes it feel slow, late and disconnected from the key. A launcher that opens hundreds of
times a day with no open or close animation is right.

### 2. What is it for?

Every animation needs one answer to "why does this move?":

- **Spatial consistency:** a toast enters and leaves by the same edge, so dragging it away feels
  obvious; a panel slides from the side its button sits on.
- **State indication:** a button that morphs from Run to Running shows the change.
- **Explanation:** an onboarding step that shows how a wire is drawn.
- **Feedback:** a button that presses down when pressed, so the person knows it heard them.
- **Preventing a jarring change:** something that would otherwise appear, vanish or jump.

If the only answer is "it looks good" and the person will see it often, it does not animate.

Also ask whether motion helps the job here. Data a person is reading or acting on (a table, a
chart, a figure on a card) does not move for style. A decorative pointer-tracking tilt can be fine
on a demo page; on a working chart it is in the way.

### 3. What easing?

```
Is the element entering or leaving?
  Yes: ease-out (starts fast, feels responsive)
  No:
    Is it moving or morphing on screen?
      Yes: ease-in-out (accelerates, then settles)
    Is it a hover or colour change?
      Yes: ease
    Is it constant motion (a progress bar, a flowing dash on a wire)?
      Yes: linear
    Otherwise: ease-out
```

Use strong custom curves. The built-in CSS curves are too weak to feel intended:

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);      /* strong ease-out for UI */
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);  /* strong ease-in-out for on-screen movement */
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);   /* iOS-like sheet curve, from Ionic */
```

These are the defaults when the project has none. A project's own easing tokens win (**Design**,
`playbooks/design.md`, step 7: on tokens only); a value missing from them is added as a token,
named for its role.

**Never ease-in on interface motion.** It starts slow, which delays the movement at the exact
moment the person is watching. A dropdown on ease-in at 300 ms feels slower than the same dropdown
on ease-out at 300 ms. Do not invent curves from scratch: take stronger variants of the standard
ones from easing.dev or easings.co.

### 4. How fast?

| Element | Duration |
| --- | --- |
| Button press feedback | 100 to 160 ms |
| Tooltip, small popover | 125 to 200 ms |
| Dropdown, select, menu | 150 to 250 ms |
| Dialog, drawer, panel | 200 to 500 ms |
| Onboarding or an explanation | Can be longer |

**Interface motion stays under 300 ms.** Dialogs, drawers, sheets and toasts are the documented
exceptions: dialogs and drawers up to 500 ms, and a toast may use a slower 400 ms `ease` when the
whole component is tuned to it (see "Cohesion" in `design/engineering/design-engineering.md`). A
180 ms dropdown feels more responsive than a 400 ms one.

## Perceived speed

Speed in motion changes how fast the whole product feels:

- A spinner that turns faster makes the same load feel shorter.
- A 180 ms select feels more responsive than a 400 ms one.
- Once one tooltip in a toolbar is open, the next opens at once with no delay and no animation, and
  the whole toolbar feels faster.

Easing does the same: ease-out at 200 ms feels faster than ease-in at 200 ms because the person
sees movement at once.

## How a moving thing should feel

These come from Apple's design talks, chiefly *Designing Fluid Interfaces* (WWDC 2018), translated
to the web. An interface feels alive when motion **starts from the value on screen now, takes the
hand's velocity, carries momentum forward, and can be caught and reversed at any instant.** Springs
are the tool for this because they are interruptible and carry velocity. Apple frames the aim as
four human needs: safety and predictability, understanding, achievement, and joy.

1. **Response: no latency.** The feeling of direct control falls away the moment lag appears.
   Respond on pointer-down, not on release. Audit every debounce, artificial timer and transition
   wait on the input path. Feedback runs through the whole interaction: a card being dragged, a
   slider, a panel being pulled follow the pointer the whole way, never only at the end.
2. **Direct manipulation: one to one.** What is held moves with the pointer and keeps the offset
   from where it was grabbed. A card that jumps to centre itself under the pointer breaks the
   illusion. Capture the pointer, and keep a short history of positions and times for the
   velocity at release. The build is in `gestures.md`.
3. **Interruptibility: the most important principle.** The thought and the gesture happen
   together. A person must be able to catch a moving thing and send it back without waiting.
   Never lock out input during a transition; always animate from the value on screen, never from
   the target; when a gesture reverses, carry its velocity through instead of cutting it; move a
   2D thing with two independent springs, one for x and one for y. The checks are in
   `interrupt.md`.
4. **Behaviour over animation.** A scripted, fixed-duration animation cannot answer new input. A
   spring can: new input only changes its target. Use springs for anything a person can touch.
   Think in two numbers: **damping ratio** (1.0 settles with no overshoot; below 1.0 overshoots,
   lower is bouncier) and **response** (how quickly it reaches the target, in seconds; not a
   duration, since a spring's settle time comes from its parameters). Start interface motion at
   damping 1.0. Add bounce (about 0.8) only when the gesture itself carried momentum: overshoot on
   a menu that faded in feels wrong; overshoot on a card that was thrown feels right.
5. **Velocity handoff.** When the hand lets go, the animation continues at the hand's speed, so
   there is no seam between dragging and animating.
6. **Momentum projection.** Do not snap to the nearest place from where the pointer was released.
   Project where the throw would come to rest and snap to the place nearest that.
7. **Spatial consistency.** "If something disappears one way, we expect it to emerge from where it
   came." Enter and leave along one path. Anchor a menu, popover or sheet to what opened it.
8. **Hint in the direction of the gesture.** The frames in between point at the outcome. A panel
   being pulled open grows toward the hand.
9. **Rubber-banding.** At an edge, resist more the further the person pulls, instead of stopping
   dead. A hard stop reads as frozen; rising resistance reads as "responsive, and there is nothing
   more here".
10. **Gesture details.** Highlight on press and commit on release, with about 10 px of slack
    around the target and cancel by dragging away and back. Require a small movement (about 10 px)
    before committing to a drag direction, then track one to one. Detect every plausible gesture
    from the first move and drop the losers once intent is clear. Pay the double-click delay only
    where a double click really exists.
11. **Smooth frames.** Smoothness is what is in the frames, not only how many there are. A slight
    stretch or blur can encode very fast motion. Animate `transform` and `opacity`; the rest is in
    `performance.md`.
12. **Sound and haptics agree with the picture.** Causality: it is obvious what caused the
    feedback, and it fires on the causal event (the card landing, the toggle flipping). Harmony:
    picture, sound and haptic land on the same frame. Utility: feedback only where it earns its
    place (success, error, commit, a snap); too much trains people to ignore all of it.
    `design/play.md` adds: sound is quiet, short and off by default on shared screens.

The values, the projection function and the rubber-band function are in `gestures.md`; the full
Apple chapter, including materials and the eight design principles, is
`design/engineering/apple.md`.

## Springs: when and how

Springs feel natural because they simulate physics. They have no fixed duration; they settle by
their parameters.

Use a spring for:

- a drag with momentum (a card thrown across the canvas, a panel flicked shut);
- a thing that should feel alive (a status island that grows with what it holds);
- a gesture that can be interrupted part way;
- decorative pointer tracking.

Pointer tracking tied straight to the pointer feels mechanical because it has no motion of its own.
Interpolate it with a spring instead:

```jsx
import { useSpring, useTransform } from 'motion/react';

// mouseX is a motion value (useMotionValue), set on pointermove

// Without a spring: instant, mechanical
const rotation = useTransform(mouseX, (x) => x * 0.1);

// With a spring: has momentum, feels natural
const springRotation = useSpring(rotation, { stiffness: 100, damping: 10 });
```

That works because the motion is decoration. On a working chart, no motion is better. Know when
decoration helps and when it is in the way.

Two ways to configure one:

```js
// Apple's way (recommended: easier to reason about)
{ type: "spring", duration: 0.5, bounce: 0.2 }

// Physics (more control)
{ type: "spring", mass: 1, stiffness: 100, damping: 10 }
```

Keep bounce between 0.1 and 0.3 when used, and leave it out of most interface motion. Use it for
drag to dismiss, a thrown card, and the lively places `design/play.md` allows. Springs keep their
velocity when interrupted; CSS keyframes restart from zero. That is why gestures use springs.

## Reduced motion

Motion can make people ill. Reduced motion means fewer and gentler animations, not none:

- keep opacity and colour changes that help a person understand what happened;
- remove movement and position changes, parallax and springs with overshoot;
- keep direct manipulation: a dragged card still follows the pointer, because the person makes
  that motion;
- avoid motion that fills the window, slow looping oscillation (near one cycle every 5 s) and
  sudden brightness jumps (ease a theme change).

Respond to three separate settings: `prefers-reduced-motion: reduce` (cross-fades or the end state
instead of slides and springs), `prefers-reduced-transparency: reduce` (solid surfaces instead of
blur) and `prefers-contrast: more` (near-solid backgrounds with a defined border).

jstack's own chapters set the reduced form for their surfaces: a panel reaches its end state at
once (`design/panels.md`), a delight keeps its meaning as a fade and a count (`design/play.md`),
carriers stop travelling and the bay fills (`design/flow.md`). Where a chapter names the reduced
form, use it; elsewhere use the rule above.

## Native

The web rules carry to a native shell or a native app with three changes. This section is all of
Emil Kowalski's native and React Native material jstack keeps.

- **Use the platform's spring and its reduce-motion setting,** not a web curve copied across.
  The damping and response numbers above are the platform's own.
- **Touch is not a pointer.** There is no hover; press feedback lives on the press; targets are at
  least 44 by 44 px; a tap must fire at once, without a double-tap delay
  (`touch-action: manipulation` in a WebView).
- **Judge on hardware.** Emulation misses touch feel, the keyboard, safe areas and a 120 Hz
  display. A WebView inside a desktop shell is judged in the packaged shell, not only in a browser
  tab (see `performance.md`).

## Process

- **Prototype interactively.** A working prototype is worth more than many static pictures, and it
  sets the bar the final build must meet. `design/engineering/prototype.md` builds several and
  lets the person choose by feel.
- **Design interaction and picture together.** Motion is not a layer added after the pixels.
- **Look again the next day.** Fresh eyes see what the session missed. Play it at 2 to 5 times its
  duration and step it frame by frame.

Source: adapted from Emil Kowalski's skills emil-design-eng, apple-design and mobile-native, MIT; changed for jstack.
