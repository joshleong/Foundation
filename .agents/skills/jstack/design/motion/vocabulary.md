# Motion vocabulary

Use this when a person describes a motion loosely ("the bouncy thing when the menu opens", "the way
it resists when you pull too far") and the work needs its exact name, to write a decision, brief a
jstack worker, or search a library's documentation. It names effects; building them is
`animate.md`, coordinating several is `choreograph.md`.

## How to answer

The person describes an effect. Return the matching term in this form:

```
**Stagger**: animate several items one after another with a small delay between each, creating a cascade.
```

If several terms could fit, give the best match first, then one or two alternates with a line on
how they differ.

1. **Read for intent, not keywords.** People describe what they see or feel ("springy", "slides
   off", "draws itself in"), not the technical name. Map the feeling to the glossary.
2. **Use the glossary's wording as it stands.** Its descriptions are the reference; do not
   paraphrase them.
3. **Tell close terms apart.** When two compete (clip-path and mask, pop in and bounce, shared
   element transition and layout animation), contrast them so the person can pick.
4. **When nothing matches exactly,** name the closest term and say it is an approximation, or
   describe the effect in the glossary's words ("a stagger of scale-in entrances").
5. **Stay inside the glossary.** If a term is not here, say so rather than invent one; you may
   explain the idea in these words.
6. **Keep it short.** A naming question wants a name. Lead with the term; expand only when asked.

## Examples

**By feel.** "What is it called when a popover grows out of the button you pressed instead of
from its middle?"

```
**Origin-aware animation**: an element animates out of its trigger, like a popover growing from the button that opened it instead of from its own centre, which is the CSS default.
```

**Telling two apart.** "The thing where one picture turns into another."

```
**Morph**: one shape turns smoothly into another shape, as a status island does.

Close alternates:
- **Crossfade**: if they simply fade over each other in the same spot.
- **Shared element transition**: if an element travels and transforms from one position into another.
```

**Physics.** "When you pull a panel past its end and it resists, then springs back."

```
**Rubber-banding**: resistance and snap-back when you drag past a boundary (the iOS overscroll feel).
```

**On a canvas.** "The card tips a little toward where I am dragging it and wobbles when I let go."

```
**Follow-through**: parts of an element keep moving and settle slightly after the main motion stops, adding weight.

Close alternates:
- **Squash and stretch**: if the card also deforms in the direction of travel.
- **Bounce**: if the wobble is the whole card overshooting its resting place.
```

## Glossary

### Entrances and exits: how elements appear and disappear

- **Fade in / fade out:** an element appears or disappears by changing opacity.
- **Slide in:** an element enters by sliding in from off screen (left, right, top or bottom).
- **Scale in:** an element grows from smaller to full size as it appears, often with a fade.
- **Pop in:** an element appears with a slight overshoot, as if it bounced into place.
- **Reveal:** content is uncovered gradually, often by animating a clip-path or mask.
- **Enter / exit:** the animation an element plays when it is added to or removed from the screen.

### Sequencing and timing: coordinating several elements or moments

- **Keyframes:** defined points in an animation (0%, 50%, 100%) that the browser fills between.
- **Interpolation / tween:** generating every in-between frame from a start value to an end
  value, so motion is continuous.
- **Stagger:** animate several items one after another with a small delay between each, creating
  a cascade.
- **Orchestration:** timing several animations deliberately so they feel like one coordinated
  motion.
- **Delay:** time before an animation starts.
- **Duration:** how long an animation takes.
- **Fill mode:** whether an element keeps its first or last frame's styles before the animation
  starts or after it ends (for example `forwards`).
- **Stepped animation:** an animation divided into discrete steps, like a countdown.

### Movement and transforms: changing position, size or angle

- **Translate:** move an element along the x or y axis.
- **Scale:** make an element bigger or smaller.
- **Rotate:** spin an element around a point.
- **Skew:** slant an element along the x or y axis, shearing it out of its rectangle.
- **3D tilt / flip:** rotate in 3D space (`rotateX` / `rotateY`) to add depth.
- **Perspective:** how strong the 3D effect looks; a lower value exaggerates depth, as if the
  viewer were closer.
- **Transform origin:** the anchor point a scale or rotation grows or spins from.
- **Origin-aware animation:** an element animates out of its trigger, like a popover growing from
  the button that opened it instead of from its own centre, which is the CSS default.

### Transitions between states: connecting one state, view or element to another

- **Crossfade:** one element fades out as another fades in, in the same spot.
- **Continuity transition:** a change that keeps the person oriented by connecting before and
  after, for example the same rectangle growing and shrinking.
- **Morph:** one shape turns smoothly into another shape, as a status island does.
- **Shared element transition:** an element travels and transforms from one position into
  another, like a card on the canvas expanding into its detail panel.
- **Layout animation:** when an element's size or position changes, it animates to the new spot
  instead of snapping.
- **Accordion / collapse:** a section expands and collapses its height to show or hide content.
- **Direction-aware transition:** content slides one way going forward and the other way going
  back, so navigation has a direction.

### Scroll: motion tied to scrolling or moving between views

- **Scroll reveal:** elements fade or slide into place as they enter the viewport.
- **Scroll-driven animation:** an animation whose progress is tied to scroll position.
- **Parallax:** background and foreground move at different speeds while scrolling, creating
  depth.
- **Page transition:** an animation that plays when moving from one page or route to another.
- **View transition:** the browser morphs between two states or pages, connecting shared elements.

### Feedback and interaction: answering the person's actions

- **Hover effect:** a visual change when the pointer moves over an element.
- **Press / tap feedback:** a slight scale-down when an element is pressed, so it feels physical.
- **Hold to confirm:** a progress fill while the person holds a button.
- **Drag:** moving an element by grabbing it, often with momentum when released.
- **Drag to reorder:** dragging items in a list to rearrange them while the others shift to make
  room.
- **Swipe to dismiss:** dragging an element off screen to close it, like a drawer or a toast.
- **Rubber-banding:** resistance and snap-back when you drag past a boundary (the iOS overscroll
  feel).
- **Shake / wiggle:** a quick side-to-side jitter signalling an error or a refused input.
- **Ripple:** a circle expanding from the point of a press, confirming it.

### Easing: how speed changes over an animation

- **Easing:** the rate at which an animation speeds up or slows down.
- **Ease-out:** starts fast, ends slow. The default for most interface motion and anything
  answering the person.
- **Ease-in:** starts slow, ends fast. Usually avoided; it can feel sluggish.
- **Ease-in-out:** slow, fast, slow. Good for an element already on screen moving from A to B.
- **Linear:** constant speed. Avoid for interface motion; keep it for spinners, progress and
  constant flow.
- **Cubic-bezier:** a custom easing curve defined for precise control.
- **Asymmetric easing:** a curve that accelerates and decelerates at different rates. It feels
  more alive than a symmetric one.

### Springs: physics-based motion instead of fixed-duration easing

- **Spring:** motion driven by physics (tension, mass, damping) rather than a set duration.
- **Stiffness / tension:** how strongly the spring pulls toward its target. Higher feels snappier.
- **Damping:** how quickly a spring settles. Lower damping means more bounce and oscillation.
- **Mass:** how heavy the element feels. More mass makes it slower and more sluggish.
- **Bounce:** a spring that overshoots and settles, adding play.
- **Perceptual duration:** how long a spring takes to look finished, though it keeps micro-settling
  underneath.
- **Momentum:** motion that carries velocity, especially after a drag or an interruption.
- **Velocity:** how fast and in which direction an element moves. A spring carries it into the
  next animation when interrupted, so a thrown card keeps its speed.
- **Interruptible animation:** an animation that can be redirected part way instead of finishing
  first.

### Looping and ambient motion: animations that run on their own

- **Marquee:** text or content that scrolls in a continuous loop.
- **Loop:** an animation that repeats, a set number of times or forever.
- **Alternate (yoyo):** a loop that plays forward then in reverse each time, instead of jumping
  back to the start.
- **Orbit:** an element circling another on a continuous path.
- **Pulse:** a gentle repeating scale or opacity change to draw attention.
- **Float:** a gentle, continuous up-and-down drift that makes a still element feel weightless.
- **Idle animation:** subtle motion that plays while an element waits to be used.

jstack's taste is "quiet at rest" (`design/taste.md`): every term in this group is a tell on a
work surface unless the motion shows work moving.

### Polish and effects

- **Blur:** a blur filter used to soften an element or hide small imperfections.
- **Clip-path:** clipping an element to a shape, used for reveals, masks and before/after sliders.
- **Mask:** hiding or showing parts of an element with a shape or gradient; like clip-path, but
  with soft edges that can fade.
- **Before / after slider:** a draggable divider that wipes between two overlaid images.
- **Line drawing:** an SVG path that draws itself in, as if an invisible pen traced it (a wire
  being drawn between two bays).
- **Text morph:** text that animates character by character when it changes, drawing attention to
  the new value.
- **Skeleton / shimmer:** a placeholder with a moving sheen shown while content loads.
- **Number ticker:** digits rolling or counting to a value.
- **Tabular numbers:** fixed-width digits, so numbers do not shift as they change. Essential for
  tickers, timers and counters.
- **Typewriter:** text appearing one character at a time, as if typed.

### Performance: what keeps motion smooth

- **Frame rate (FPS):** frames drawn per second. 60 is the baseline for smooth motion; 120 on
  newer displays.
- **Jank:** visible stutter when the browser drops frames because it cannot keep up.
- **Dropped frame:** a frame the browser missed its deadline to draw, causing a small hitch.
- **Compositing:** letting the GPU move or fade an element on its own layer without redoing layout
  or paint.
- **will-change:** a CSS hint that an element is about to animate, so the browser can promote it
  to its own layer ahead of time.
- **Layout thrashing:** reading layout (`offsetHeight`, `getBoundingClientRect`) right after writing
  styles, again and again, which forces the browser to recalculate layout each time.

### Principles to know

- **Purposeful animation:** motion serves a function (orient, give feedback, show relationships),
  not only decoration.
- **Anticipation:** a small wind-up in the opposite direction before a move, hinting at what comes.
- **Follow-through:** parts of an element keep moving and settle slightly after the main motion
  stops, adding weight.
- **Squash and stretch:** deforming an element as it moves to show weight, speed and flexibility.
- **Perceived performance:** the right animation makes an interface feel faster, even when it is
  not.
- **Frequency of use:** the more often a person sees an animation, the shorter and subtler it
  should be.
- **Spatial consistency:** animating so an element keeps its identity and position across states,
  so people never lose track of where things went.
- **Hardware acceleration:** animating transform and opacity lets the GPU keep motion smooth.
- **Reduced motion:** respecting the person's reduced-motion setting by toning motion down or
  removing it.

Source: adapted from Emil Kowalski's skills animation-vocabulary, MIT; changed for jstack.
