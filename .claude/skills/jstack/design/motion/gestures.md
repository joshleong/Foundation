# Gestures: drag, swipe, throw and hold

Use this when building or fixing anything a person drags, swipes, throws, holds or dismisses with
a gesture: a card picked up and moved on the canvas, a wire drawn from a bay, a panel pulled open
or resized, a sheet, a toast swiped away, drag to reorder in a list, hold to confirm. Also when a
gesture feels laggy, does not stay with the pointer, jumps on release, or cannot be caught part
way. This matters most for canvases, cards, wires and panels. The feel the house wants (weight,
places, landing) is `design/play.md`; how a lane looks while it is drawn is `design/flow.md`; the
thin line that shows while something is adjusted is `design/guides.md`.

A gesture is direct manipulation: while the pointer is down, the thing is the hand; the moment it
lifts, physics takes over. Every rule below follows from that split.

## First decision: build it, or use what exists?

A drawer gesture done properly means momentum, an overlay whose opacity follows the drag,
dismissal by velocity, focus trapping and Escape to close. That is weeks of edge cases. **For a
bottom sheet or drawer, default to Base UI's Drawer** (`@base-ui/react/drawer`): swipe to dismiss,
snap points and focus trapping. If the project already uses another drawer library, such as Vaul,
keep it. For reordering a list, a drag-and-drop library (dnd kit) handles keyboard, screen readers
and auto-scroll. Build the gesture yourself only when no library covers it: a canvas where cards
move freely, wires drawn between bays, a bespoke card throw. When unsure, read
`design/engineering/libraries.md`.

## The two phases of every gesture

Walk this split for any gesture you build. Mixing the phases is the first cause of gestures that
feel wrong.

```
Is the pointer down?
├── Yes: TRACK phase. Position maps 1:1 to the pointer.
│        No easing. No duration. No spring on position. The thing IS the hand.
└── No:  RELEASE phase. Physics finishes the motion.
         A spring seeded with the release velocity, or a CSS transition
         when the component is CSS-only (Base UI Drawer, hold to confirm). Never a keyframe.
```

### Track phase

- **One to one means one to one.** Drive position from a motion value (`useMotionValue`) or
  direct `transform` writes, never a spring or a transition. A spring during tracking makes the
  thing trail the pointer and feel disconnected, like dragging it through syrup.
- **Keep the grab offset.** The point under the pointer at press stays under it. A card that jumps
  to centre itself on the pointer breaks the illusion at once.
- **Capture the pointer** (`setPointerCapture`) once the drag starts, so tracking continues when
  the pointer leaves the element, the panel or the window.
- **Wait for intent.** Require a small movement before a press becomes a drag: about 4 px with a
  mouse, about 10 px on touch. Below it, a press is a click (select the card, open the menu). After
  it, commit to the drag and track one to one. On a scrolling list, the threshold also decides the
  axis: commit to the axis the first movement chose.
- **One pointer at a time.** Ignore extra pointers after the drag begins (`if (isDragging) return`);
  otherwise switching fingers, or a palm on a touch screen, makes the thing jump.
- **Write `transform` on the dragged element itself.** Never move children by updating a CSS
  variable on a parent: variables inherit, so every change recalculates styles for every
  descendant. This exact bug made Vaul's drag laggy past about 20 list items; writing `transform`
  on the element fixed it.
- **No framework state per move.** A re-render on every pointer move drops frames. Motion values
  and direct style writes skip the render cycle. Commit the position to the document once, on
  release.
- **Keep a short history.** Record the last few positions with their time stamps, not only the
  current point: the release needs a velocity.
- **Rubber-band at the edges.** Past a boundary the thing moves a fraction of the distance
  (Motion: `dragElastic` about 0.2), not dead stop. A hard stop feels like a wall; resistance
  says "nothing further" physically. Apple's function, where `dimension` is the size of the area
  and the further past the edge, the less the thing follows:

```js
function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
```

- **Feedback runs the whole way.** The thing, its shadow, the place it would land and any linked
  value change continuously during the drag, never only at the end.

### Weight while held

`design/play.md` asks that held things "follow the hand with a little lag and lean into their
motion". Read that through the track rule: the **position** stays one to one under the grab
offset, and the lag and lean live in **secondary values** driven by a spring from the pointer's
velocity: a small tilt toward the direction of travel, the shadow's offset, a slight squash. The
thing feels heavy without leaving the hand. Keep tilt small (a couple of degrees) and settle it
back to flat when the hand stops. Lifting is one shadow step and a small scale up; pressing is a
small scale down; both on the independent `scale` property so they compose with the position
transform.

### Release phase

- **A custom drag ends on a spring seeded with the gesture's velocity.** The thing leaves the hand
  at the speed it was moving. A fixed-duration ease here makes every throw land the same way, which
  reads as fake.
- **Hand off velocity exactly.** Some spring APIs want velocity relative to the remaining distance:

```
relativeVelocity = gestureVelocity / (targetValue - currentValue)
```

  For a thing at `y = 50` with its target at `y = 150` (100 px to go) and the pointer moving at
  50 px/s, the initial spring velocity is `50 / 100 = 0.5`. Motion takes absolute px/s directly
  (its `velocity` option), so usually you hand it the raw value.

- **Project where a throw would rest, then choose the target.** Do not snap to the nearest place
  from the release point. Apple's projection, from the *Designing Fluid Interfaces* sample code:

```js
// decelerationRate about 0.998 for normal scroll feel; 0.99 for snappier
function project(initialVelocity /* px/s */, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate);
}

const projectedEndpoint = currentPosition + project(releaseVelocity);
const target = nearestSnapPoint(projectedEndpoint);  // choose from the projection
animateSpringTo(target, { velocity: releaseVelocity }); // then hand off velocity
```

  The textbook `v² / (2 · deceleration)` is not what Apple ships; use the exponential form above.
  Good sheets and carousels (Vaul, Embla) behave this way. On a canvas, snap points are the slots
  of a section, the grid, a stack or a place such as the trash.

- **Velocity from the history:**

```js
function velocityOf(history) {
  const a = history[0], b = history[history.length - 1];
  const dt = (b.t - a.t) / 1000;
  return dt > 0 ? { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt } : { x: 0, y: 0 };
}
```

  Use only the last 50 to 100 ms of history. A pointer that stopped before it lifted has zero
  velocity; an older sample would throw a card the person meant to place.

- **Dismiss on distance or velocity.** Passing a distance threshold (about 40 to 50% of the
  travel) dismisses, and so does a fast flick over a short distance. In Motion, read both from
  `onDragEnd`'s `info.offset` and `info.velocity`. Without a library:

```js
const timeTaken = Date.now() - dragStartTime.current;
const velocity = Math.abs(swipeAmount) / timeTaken; // px per ms

if (Math.abs(swipeAmount) >= SWIPE_THRESHOLD || velocity > 0.11) {
  dismiss();
}
```

  Distance-only thresholds make flicks feel ignored.

- **Bounce belongs at the end of a drag only.** A drag applies force, like throwing a ball at a
  wall, so a slight bounce on release feels physical. The same thing closed by a button gets
  **no** bounce: no force was applied. Keep bounce between 0.1 and 0.3, and remember it scales the
  other way from size: smaller things need more bounce to read the same. Apple's values:

| Interaction | Damping ratio | Response |
| --- | --- | --- |
| Move or reposition | 1.0 | 0.4 s |
| Rotation | 0.8 | 0.4 s |
| Drawer or sheet | 0.8 | 0.3 s |

  In Motion, `bounce` and `duration` map closely to damping and response; a safe house default is
  `bounce: 0` everywhere, with bounce kept for momentum. (Motion's `damping` is a physics
  coefficient, not Apple's ratio.) `design/play.md`'s "one small overshoot" on landing is this
  rule: the landing follows a drag, so it may overshoot once.

- **Snap back fast.** If the gesture does not pass the threshold, return quickly on the spring. A
  slow snap-back feels like the interface disagreeing with the person in slow motion.
- **Two springs for two axes.** A thing thrown diagonally settles on an x spring and a y spring.
  One spring on the 2D distance falls out of step when the two velocities differ.

## Interruptibility is not optional

The person must be able to catch a sheet mid-close and drag it back, or grab a card while it is
still landing. Springs allow this: retargeted part way, they keep their current velocity, so the
redirect is continuous. On a new pointer-down during a settle, stop the spring, read the value on
screen, and start tracking from there with the new grab offset. CSS `@keyframes` restart from zero
and cannot be caught; this is why Sonner's early CSS enter animation made toasts jump when a second
toast arrived. **Never use a keyframe animation on anything a gesture can touch.** CSS transitions
and springs only. The full set of checks is `interrupt.md`.

## Linked values

The dragged thing is rarely alone: an overlay fades, the page behind scales, a place opens as a
card comes near. Derive these from the drag's progress; do not animate them separately.

```jsx
const y = useMotionValue(0);
const overlayOpacity = useTransform(y, [0, drawerHeight], [1, 0]);
```

One source of truth keeps the overlay exactly as faded as the drawer is dismissed, during the
gesture and when the person reverses. Two separate animations drift apart the moment a gesture is
interrupted. On a canvas, the trash's opening (`design/play.md`) is a value of the carried card's
distance to it, not a timer started when it comes near.

## Motion drag props

```jsx
const y = useMotionValue(0);

<motion.div
  drag="y"
  style={ { y } }
  dragConstraints={ { top: 0 } }
  dragElastic={0.2}
  dragMomentum={false}
  onDragEnd={(e, info) => {
    if (info.offset.y > threshold || info.velocity.y > 500) dismiss();
    else animate(y, 0, { type: 'spring', duration: 0.5, bounce: 0.2, velocity: info.velocity.y });
  } }
/>
```

`dragMomentum` is on by default: right for a thrown card, wrong for a plain reposition; turn it off
when the thing should stop where the hand stops. The example turns it off because `onDragEnd` hands
the release to its own spring. `dragConstraints` takes a ref or a bounds object.

## Sheets without springs: the iOS sheet curve

Base UI's Drawer is unstyled, so its motion is yours. The curve Vaul uses to copy the iOS sheet in
pure CSS is `cubic-bezier(0.32, 0.72, 0, 1)` over **500 ms**. It is very steep at the start, which
lets 500 ms still feel quick while landing with a gentle, spring-like settle. Three rules:

- A **small floating drawer** (not touching the window edge) overrides to about 200 ms; the 500 ms
  iOS timing reads right only on a full-width sheet attached to an edge:

```css
.DrawerPopup    { transition: transform 0.2s cubic-bezier(0.165, 0.84, 0.44, 1); }
.DrawerBackdrop { transition: opacity  0.2s cubic-bezier(0.165, 0.84, 0.44, 1); }
```

- **The component feels like one thing.** If the drawer opens in 200 ms, its height changes and
  content crossfades live in the same timing family; one slow part makes the whole feel broken.
- **No transition while the pointer is down.** The popup has `data-swiping` during a drag, so turn
  the transition off there (`.DrawerPopup[data-swiping] { transition: none; }`), or the drawer
  trails the hand.

Mark interactive children with `data-base-ui-swipe-ignore` so pressing a button inside the drawer
does not start a drag. On a child that scrolls along one axis, like a horizontal row of chips, set
it to `x` so vertical drags still move the drawer. With Vaul the attribute is `data-vaul-no-drag`.

## Spatial consistency

**A thing is dismissed the way it entered.** Sonner's toast slides up from the bottom, so a swipe
down dismisses it: enter and exit share one axis, which makes the gesture discoverable without
instruction. A gesture that dismisses along an axis the thing never moved on has to be learned;
one that reverses the entrance is felt. A panel that slid in from the right is pushed back to the
right.

## Hold gestures are asymmetric

Hold to delete and other press-and-hold interactions run **linear** during the hold: the
animation shows time passing, and time passes linearly; any other curve lies about how long is
left. Released early, it snaps back fast on ease-out. The deliberate phase is slow and honest; the
cancel is instant. Symmetric timing here is a bug.

## On a canvas

These follow from the rules above; they are jstack's additions for canvases, cards, wires and
panels, not Emil Kowalski's.

- **Pan and zoom track the input.** A wheel or trackpad pan moves the view by the delta on the
  same frame; a pinch zooms about the point between the fingers (or the pointer for a wheel zoom),
  so that point stays still on screen. A thrown pan may coast with the projection above and stops
  dead on the next pointer-down.
- **A drag near the canvas edge scrolls the canvas,** at a speed that grows with how close the
  pointer is to the edge, and stops the moment the pointer moves away. The carried card stays
  under the pointer while the world moves.
- **A wire's loose end is the pointer.** While a lane is drawn, the path is recomputed from the bay
  to the pointer on each move with no easing; bays that can take it open (`design/flow.md`). Drops
  snap at once; a drop on nothing returns the end to its bay fast (`recipes.md`, "A wire being
  drawn").
- **A splitter or resizable panel edge tracks one to one** and clamps with rubber-banding at its
  minimum and maximum, then settles to the clamp on release. Write the panel size during the drag
  with a transform or a single layout write per frame; commit it once on release.
- **A selection marquee** is a guide (`design/guides.md`): a hairline rectangle from the press
  point to the pointer, no animation, gone the frame the pointer lifts.
- **Escape cancels a drag.** The card returns to where it was picked up on a fast spring with no
  bounce, the wire end retracts, the panel returns to its size. Every drag has a keyboard
  equivalent elsewhere (cut and paste, a move command, arrow keys on a selection).

## Touch, pen and the input checklist

Run this for every gesture you ship:

- **Test on the real input.** A trackpad simulation lies about touch. If the product runs on touch
  screens or pen tablets, try it there; open the dev server from the device by its local address.
  A 60 Hz monitor hides roughness that a 120 Hz screen shows.
- **Hit targets.** At least 24 by 24 px with a mouse (the jstack floor in **Design**, step 9) and 44
  by 44 px on touch. Grow a small visual target with an invisible `::before` hit area rather than
  growing the layout.
- **`touch-action` names what the browser may still do.** `touch-action: pan-y` on a horizontal
  swipe (the browser keeps vertical scrolling), `pan-x` on a vertical drag handle, `none` only on a
  surface that owns every axis, such as the canvas. `none` on something the person must scroll
  past traps them.
- **Stop scroll chaining.** `overscroll-behavior: none` on the canvas and the app root, `contain`
  on inner scrollers (a sheet's content, a list in a panel), so reaching the end of a list does not
  bounce the window or pan the canvas. Never block it with a `touchmove` listener calling
  `preventDefault()`; that makes the listener non-passive and costs frames.
- **Gate hover** behind `@media (hover: hover) and (pointer: fine)`: touch fires false hovers on
  tap, and the hover stays stuck until the next tap elsewhere.
- **Controls are not selectable text.** `user-select: none` on drag handles, card carriers, chips
  and buttons, so a long press or a drag does not select their labels. Never on `body`: names,
  figures and error messages are content people copy.
- **Feedback on press.** `:active` or `pointerdown`, never only `click`, which answers when the
  finger leaves.

## Reduced motion

Tracking is direct manipulation: the person produces the motion, so it stays. What reduces: the
coast after a throw, bounce, tilt, and any decoration around the gesture. On release under
`prefers-reduced-motion`, settle with a short opacity and position change instead of a bouncing
spring.

## When it still feels wrong

A spring that feels "weird" is usually fixed by more damping. A gesture that stutters is a
performance problem: check the track-phase rules first, then `performance.md`. To find a feeling
you cannot name, record the gesture and scrub it frame by frame.

Source: adapted from Emil Kowalski's skills gestures, apple-design, emil-design-eng and mobile-native, MIT; changed for jstack.
