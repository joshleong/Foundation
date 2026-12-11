# Apple's principles for desktop interfaces

Use this when building or reviewing an interface that should feel fluid and physical (gesture-driven
panels and cards, springs, sheets, momentum, transitions that can be caught), or when deciding on
materials and depth, type tracking and leading, reduced motion, or the design foundations (feedback,
wayfinding, restraint) behind it. It is Apple's approach, from its WWDC design talks (chiefly
*Designing Fluid Interfaces*, WWDC 2018), translated for the web and for desktop tools. The motion
build is in `design/motion/gestures.md` and `design/motion/principles.md`; this file is the
reasoning and the parts those do not carry: materials, typography and the eight principles.

jstack's taste comes first where they meet: physicality is behaviour and structure, never gloss,
glass or glow on a work surface (`design/taste.md`). Apple's materials below apply to floating
chrome over a canvas, and only where the project's design document allows translucency.

## The through-line

An interface feels alive when **motion starts from the value on screen, takes the hand's velocity,
carries momentum forward, and can be grabbed and reversed at any instant.** Springs make all of this
natural because they are interruptible and carry velocity.

Apple's framing: when the interface lines up with the way we think and move, it stops feeling like
a computer and becomes an extension of us. It does this by behaving like the physical world: things
answer at once, move continuously, carry momentum, resist at edges and can be redirected part way.
Apple names four human needs it serves: **safety and predictability, understanding, achievement and
joy**. Every rule below serves one of them.

## 1. Response: remove latency

The moment lag appears, the feeling of direct control falls away. Response is the base everything
else stands on.

- **Answer on pointer-down, not on release.** Highlight a button the instant it is pressed. Waiting
  for `click` to show feedback feels dead.
- **Watch every latency.** Audit debounces, artificial timers, transition waits and the tap delay on
  touch. Anything on the input path that is not essential is a regression.
- **Feedback is continuous during the interaction, not only at its end.** For a drag, a slider, a
  splitter or a drawer, the interface follows the pointer one to one all the way; it never animates
  only when the gesture completes.

```css
/* Feedback lives on the press, and it is instant */
.button:active {
  transform: scale(0.97);
  transition: transform 100ms ease-out;
}
```

## 2. Direct manipulation: one to one

"Touch and content should move together." What is dragged stays with the pointer and keeps the
offset from where it was grabbed. A card that snaps to centre itself under the pointer breaks the
illusion at once.

- Pointer Events with `setPointerCapture`, so tracking continues outside the element.
- Keep a short history of positions and times from the last few `pointermove` events; the release
  needs a velocity.

```js
el.addEventListener('pointerdown', (e) => {
  el.setPointerCapture(e.pointerId);
  const grabOffset = e.clientY - el.getBoundingClientRect().top; // respect where it was grabbed
  // ...track position and time stamp history for velocity
});
```

## 3. Interruptibility: the most important principle

"The thought and the gesture happen in parallel." Every animation can be interrupted and
redirected at any moment. A person can grab a moving thing and send it back without waiting. A
closing panel that is grabbed again follows the hand; it does not finish closing first and then
reopen.

- **Never lock out input during a transition.**
- **Animate from the presentation value, never the target.** On interrupt, read the element's live
  transform and start the new animation from there. Starting from the logical value causes a jump.
- **Do not use CSS transitions or `@keyframes` for anything gesture-driven;** they cannot be grabbed
  and reversed smoothly. Springs start from the current value by default.
- **When a gesture reverses, blend velocity instead of cutting it.** Replacing one animation with
  another at a reversal makes a velocity break, a "brick wall". Spring libraries that carry velocity
  through a retarget avoid it. (iOS does this natively with additive animations; on the web, choose
  a spring library that retargets from the current velocity.)
- **Split 2D motion into separate x and y springs.** One spring on the 2D distance falls out of step
  when the two velocities differ.

The checks are `design/motion/interrupt.md`.

## 4. Behaviour over animation: springs

"Think of animation as a conversation between you and the object, not something prescribed by the
interface." A scripted fixed-duration animation cannot answer new input. A spring can: new input
only changes its target, and the motion stays continuous. Use springs for anything a person can
touch.

Apple replaced the physics triplet (mass, stiffness, damping) with two numbers designers can reason
about:

- **Damping ratio** controls overshoot. 1.0 is critically damped: no bounce, a smooth settle. Below
  1.0 overshoots and oscillates; lower is bouncier.
- **Response** is how quickly the value reaches its target, in seconds. Lower is snappier. **It is
  not a duration:** a spring has no fixed duration; its settle time comes from its parameters.

Defaults:

- Start most interface motion at **damping 1.0**: graceful and quiet.
- Add bounce (**damping about 0.8**) **only when the gesture carried momentum** (a flick, a throw, a
  drag released). Overshoot on a menu that faded in feels wrong; overshoot on a card that was thrown
  feels right.

Values Apple ships:

| Interaction | Damping | Response |
| --- | --- | --- |
| Move or reposition (picture in picture) | 1.0 | 0.4 |
| Rotation | 0.8 | 0.4 |
| Drawer or sheet | 0.8 | 0.3 |

**On the web (Motion):** the `bounce` and `duration` spring API maps closely to damping and
response. A safe house style is `bounce: 0` springs by default (Motion's `damping` is a physics
coefficient, not Apple's ratio), with bounce kept for momentum-driven, physical interactions.

```js
import { animate } from 'motion';

// Critically damped default (no overshoot)
animate(el, { y: 0 }, { type: 'spring', bounce: 0, duration: 0.4 });

// After momentum: a little bounce, only because a flick came first
animate(el, { y: target }, { type: 'spring', bounce: 0.2, duration: 0.4 });
```

## 5. Velocity handoff: the seam between drag and animation

When a gesture ends, the animation continues at the pointer's exact velocity, so there is no
visible seam between dragging and animating. This detail separates fluid from fine.

Pass the release velocity as the spring's initial velocity. Some spring APIs want **relative**
velocity, the gesture's velocity over the remaining distance:

```
relativeVelocity = gestureVelocity / (targetValue - currentValue)
```

For an element at `y = 50` with its target at `y = 150` (100 px to go) and the pointer at 50 px/s,
the initial velocity is `50 / 100 = 0.5`. Motion takes absolute px/s directly (its `velocity`
option), so usually you pass the raw value.

## 6. Momentum projection: go where the gesture is going

"Take a small input and make a big output." Do not snap to the nearest boundary from the release
point. Use velocity to **project the resting position**, like scroll deceleration, then snap to the
target nearest that projected point. That is what makes a flick feel like a throw.

Apple's projection function, from the *Designing Fluid Interfaces* sample code:

```js
// decelerationRate about 0.998 for normal scroll feel; 0.99 for snappier
function project(initialVelocity /* px/s */, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate);
}

const projectedEndpoint = currentPosition + project(releaseVelocity);
const target = nearestSnapPoint(projectedEndpoint);    // choose from the projection
animateSpringTo(target, { velocity: releaseVelocity }); // then hand off velocity (section 5)
```

The textbook `v² / (2 · deceleration)` is not what Apple ships; use the exponential form above. Good
sheets and carousels (Vaul, Embla) behave this way.

## 7. Spatial consistency: symmetric paths, anchored origins

"If something disappears one way, we expect it to emerge from where it came."

- **Enter and leave along one path.** A panel that slides in from the right is dismissed to the
  right. In from the right and out through the bottom feels disconnected.
- **Anchor interactions to their source.** A menu, popover or sheet comes from what triggered it:
  `transform-origin` at the trigger, so the relationship is obvious.

## 8. Hint in the direction of the gesture

People predict an end state from a trajectory. The frames in between point at where things are
going: Control Center modules "grow up and out toward your finger". Make the in-between frames aim
at the outcome, not interpolate blindly to it.

## 9. Rubber-banding: soft boundaries

At an edge, resist more and more instead of stopping hard. A hard stop reads as frozen; rising
resistance reads as "responsive, and there is nothing more here".

```js
// The further past the bound, the less the element follows
function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
```

## 10. Gesture details

- **Tap or click:** highlight on press (at once), commit on release. Add about 10 px of slack around
  the target, and allow cancel by dragging away and back.
- **Drag:** require a small movement (about 10 px on touch, less with a mouse) before committing to
  a direction, then track one to one.
- **Detect every plausible gesture in parallel from the first move,** then drop the losers once
  intent is clear. Avoid recognisers that report only a final state (`swipeleft`-style events):
  they throw away the continuous tracking feedback needs.
- **Keep disambiguation delays small.** Detecting a double click delays single clicks; pay that only
  where a double click exists.

## 11. Smooth frames

Smoothness is what is in the frames, not only the frame rate.

- For very fast motion, a slight motion blur or stretch encodes speed and reads better than a sharp
  streak.
- `requestAnimationFrame` is the web's display-synced clock (Apple uses `CADisplayLink`). Animate
  `transform` and `opacity`, and add `will-change` only after measuring a shift or dropped frames
  (`design/motion/performance.md`).

## 12. Materials and depth

Apple uses translucent materials as a floating layer that gives structure without taking focus. On
the web, `backdrop-filter` approximates it. For jstack, read each rule against `design/taste.md`:
work surfaces are solid tokens, depth is one tone step and a hairline, and one shadow goes only on
what is lifted.

- **Floating chrome may be a translucent layer** (`backdrop-filter: blur()` and a semi-transparent
  background) with content moving under it, instead of an opaque strip. In jstack, only chrome that
  floats over a canvas, and only where the project allows it; panels and cards stay solid.
- **Material weight encodes hierarchy:** heavier materials separate structural regions (side
  panels); lighter ones draw attention to interactive elements. **Never stack a light translucent
  surface on another**: legibility collapses.
- **Bigger surfaces read as thicker:** a stronger blur and a deeper shadow than small chips. A
  shadow may suit its context: heavier over busy content, lighter over plain ground.
- **Dim to focus; separate to keep the flow.** A task that blocks pairs its surface with a dimming
  scrim and pushes the background back. A parallel panel that does not block uses offset without a
  scrim, so the flow is not broken. For stacked sheets, dim and push back each parent in turn.
- **Vibrancy keeps text legible over changing backgrounds.** Over translucent surfaces, do not use
  flat grey text: use higher contrast, a slightly heavier weight and a small tracking increase. Put
  colour on a solid layer, not the translucent foreground.
- **Edge effects, not hard dividers.** Instead of a 1 px border under a sticky header, fade a small
  blur or gradient mask where content meets floating chrome, and only where they overlap.
- **Materialise, do not only fade.** For a blurred surface, animate the blur radius and scale
  together on enter and exit, so it reads as a material arriving rather than an opacity fade.

```css
.floating-toolbar {
  background: rgba(255, 255, 255, 0.6);
  backdrop-filter: blur(20px) saturate(180%);
  border-top: 1px solid rgba(255, 255, 255, 0.4); /* a bright top edge: light catching the material */
}
```

In a product, those values are tokens with night values. A blurred layer over a canvas that pans
repaints every frame the canvas moves (`design/motion/performance.md`).

## 13. Sound and haptics with motion

Three rules for combining senses, from *Designing Audio-Haptic Experiences*:

1. **Causality:** it is obvious what caused the feedback. It fires on the causal event (the toggle
   flipping, the card snapping home) and its character matches the action's physicality.
2. **Harmony:** picture, sound and haptic fire on the **same frame**. Latency between them breaks
   the illusion. Do not let a CSS transition lag the sound or the haptic (Vibration API).
3. **Utility:** feedback only where it earns its place. Keep sound and haptics for meaningful
   moments (success, error, commit, a snap). Too much trains people to ignore all of it.

`design/play.md` adds: sound is quiet, short and off by default on shared screens.

## 14. Reduced motion and accessibility

Reduced motion does not mean no feedback; it means a gentler equivalent that does not affect
balance. Answer three separate settings and build them into components:

- **`prefers-reduced-motion: reduce`:** replace slides, springs and parallax with short opacity
  cross-fades or the end state. Drop overshoot. Keep opacity and colour changes that aid
  understanding.
- **`prefers-reduced-transparency: reduce`:** make translucent surfaces solid: raise background
  opacity, drop the blur.
- **`prefers-contrast: more`:** near-solid backgrounds with a defined, contrasting border.

Also avoid backgrounds that move across the whole window, slow looping oscillation (near 0.2 Hz, one
cycle every 5 s) and sudden brightness jumps (ease a change between day and night). Make large moving
objects partly transparent while they travel, and fade big surfaces out during a large reposition
and back once settled.

```css
@media (prefers-reduced-motion: reduce) {
  .sheet { transition: opacity 200ms ease; transform: none !important; }
}
@media (prefers-reduced-transparency: reduce) {
  .floating-toolbar { background: white; backdrop-filter: none; }
}
```

## 15. Typography: optical sizing, tracking, leading

Apple designs type to change shape with size (*The Details of UI Typography*, WWDC 2020). The same
discipline applies on the web.

- **Tracking is specific to size; never one value for all sizes.** Large text wants negative
  tracking (letters drift apart as they grow); small text wants slightly positive tracking. A fixed
  `letter-spacing` is wrong somewhere. Tighten headings; leave body near 0.
- **Leading falls as size rises.** Tight on large headings, looser on body. More for scripts with
  tall ascenders and descenders; tighter for dense, information-heavy interface.
- **Build hierarchy from weight, size and leading together,** not size alone. Emphasise with weight:
  it adds presence without taking room. jstack holds a card to two weights and at most three sizes
  (`design/taste.md`).
- **Respect the person's text size setting.** Scale layout with the text (spacing in `rem` or `em`,
  not fixed px) so a larger font does not break the layout.
- **Start from the system font** before a custom face; it ships optical sizing, tracking tables and
  legibility tuning. Override only with a reason. A project's own type tokens decide.

```css
:root { font: 100%/1.5 system-ui, sans-serif; } /* body: system font, comfortable leading */

.figure-large {
  font-size: 2rem;
  line-height: 1.05;        /* tight leading for large text */
  letter-spacing: -0.02em;  /* negative tracking as it grows */
  font-optical-sizing: auto;
  font-variant-numeric: tabular-nums;
}
```

## 16. The eight principles

The motion and craft above serve Apple's eight design principles (*Principles of Great Design*,
WWDC 2026). Use them as the names you reason with:

1. **Purpose.** Make with intention; decide what not to build. Every feature asks for time,
   attention and trust; spend that only where it pays.
2. **Agency.** Keep people in control: offer choices, do not force one path. Back it with
   forgiveness: easy undo for slips, a confirmation only for truly destructive, irreversible
   actions (sparingly; overuse trains people to click through). jstack's form of this: removing is
   moving to a place you can visit, and deleting for good is a separate act there
   (`design/play.md`).
3. **Responsibility.** Act in the person's interest. Privacy: ask at the right moment, only for what
   is needed, openly. Safety: foresee misuse and harm, especially with AI (an allergy-aware recipe
   tool must not suggest a harmful ingredient). Add previews, confirmations and notices; cut a
   feature whose risk outweighs its value.
4. **Familiarity.** Build on what people know. Metaphors neither too literal nor too abstract (a
   trash can means delete), and honour their physics. Be consistent: things that look the same
   behave the same and live in the same place, so people can predict what happens. Break a familiar
   pattern only if you can show it is better, then test it.
5. **Flexibility.** Design for different contexts, devices and the full range of abilities. Fit the
   platform (a phone is quick touch; a desktop is deep work with a precise pointer) and the
   situation. Design inclusively (age, language, expertise, accessibility). When no one layout fits
   everyone, let people arrange and hide what they do not use.
6. **Simplicity, not minimalism.** Remove the unnecessary so the core purpose shows; hiding
   everything in one place looks minimal but is not simple. Be concise (plain words, fewer steps)
   and clear (order, spacing and contrast make the most important thing most obvious). Every element
   earns its place; sometimes adding context simplifies (a scrubber that shows time remaining). Show
   the common path first, advanced options one level deeper. jstack's version: restraint that
   removes the product is a tell (`design/taste.md`).
7. **Craft.** Attention to detail builds trust. Typography, colour that adapts to day and night,
   clear icons, and motion that gives immediate, natural feedback. Nothing is random: every spacing,
   timing and alignment is a choice you can defend. Jittery scroll, misaligned icons and layouts
   that break read as carelessness. Craft needs iteration and keeps evolving with the product.
8. **Delight.** The result of getting the other seven right, not confetti added on top. Decide the
   feeling you want (calm, confident, excited) and support it in every decision. jstack's tests for
   one delight per surface are in `design/play.md`.

Tactical rules that serve them:

- **Feedback comes in four kinds:** status, completion, warning, error. Confirm meaningful actions,
  show ongoing status, warn before problems, validate inline (not on submit).
- **Wayfinding.** Every view answers: where am I, where can I go, what is there, how do I get out?
  Never trap the person.
- **Grouping and mapping.** Nearness implies relation; put a control near what it affects, arranged
  to mirror what it changes. If a control needs a label to explain it, the mapping is weak.
- **Direct, specific labels beat safe generic ones.** Name a section for its contents ("Runs",
  "Library"), not a vague umbrella ("Home"). Specific is predictable.

## 17. Process

- **Prototype interactively:** a working demo is worth more than a stack of static designs. You find
  the interface by building and playing with it, and a working prototype sets a bar the final build
  must meet (`prototype.md`).
- **Design interaction and picture together.** "You shouldn't be able to tell where one ends and the
  other begins." Motion is not a layer added after the pixels.
- **Test with real people in real context,** and review motion with fresh eyes, slowed and frame by
  frame.

## Quick reference

| Need | Technique | Value |
| --- | --- | --- |
| Default interface spring | Critically damped, no overshoot | damping 1.0, response 0.3 to 0.4 |
| After a flick | Under-damped, slight bounce | damping about 0.8, response 0.3 to 0.4 |
| Gesture to spring velocity | Hand off the release velocity | `gestureVelocity / (target - current)` if relative |
| Where a flick lands | Project momentum | `current + (v / 1000) · d / (1 - d)`, `d` about 0.998 |
| Clean interruption | Start from the presentation value | read the on-screen transform |
| No reversal "brick wall" | Carry velocity through a retarget | a spring that blends velocity |
| Reverse or commit | Snap to the point nearest the projected end | at release |
| One-to-one drag | Pointer Events and capture | keep the grab offset |
| Feedback | On pointer-down, continuous | never only at the end |
| Boundary | Rubber-band, no hard stop | rising resistance |
| Floating chrome | A `backdrop-filter` layer, where allowed | content moves under it |
| Type tracking | Specific to size | tighten large text (`-0.02em`), body near 0 |
| Reduced motion | Cross-fade or end state, not slide or spring | `@media (prefers-reduced-motion)` |

Source: adapted from Emil Kowalski's skills apple-design, MIT; changed for jstack.
