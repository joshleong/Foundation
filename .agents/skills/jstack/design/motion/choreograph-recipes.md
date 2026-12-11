# Choreography recipes

Use this when `choreograph.md` has decided the relationships and you need the code: copy-ready
patterns for Overlap, Together, Sequence and Carry, in CSS and in Motion. The values are starting
points; tune them on a recording.

## Overlap: CSS stagger with a delay variable

For a one-off entrance (the first open of a workspace, an onboarding screen). Each element carries
its own delay in a custom property, so no class per item is needed. The gaps shrink as the group
goes on (120 ms, then 80 ms), so it reads as a wave, not a metronome.

```tsx
<div className="stagger">
  <h1 style={ { "--delay": "0ms" } }>Your first grid</h1>
  <p style={ { "--delay": "0ms" } }>First line, same beat as the title</p>
  <p style={ { "--delay": "120ms" } }>Supporting line</p>
  <div style={ { "--delay": "200ms" } }>Actions</div>
</div>
```

```css
.stagger > * {
  animation: enter 0.6s ease both;
  animation-delay: var(--delay, 0ms);
}

@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .stagger > * {
    animation-name: fade;
    animation-delay: 0ms;
  }
  @keyframes fade {
    from { opacity: 0; }
  }
}
```

- `both` is required. `backwards` applies the first keyframe during the delay, so later items do
  not flash their end state before they animate; `forwards` keeps the end state.
- Leaving out `to` makes the keyframe animate to the element's own styles.
- Changing a custom property on a parent recalculates styles for every descendant. That is fine for
  a one-off entrance; never drive per-frame values (a drag) through an inherited variable on a
  large tree.

## Overlap: Motion variants with a stagger that is not equal

```tsx
import { motion, stagger } from "motion/react";

const list = {
  hidden: {},
  show: {
    transition: {
      // Delays shrink as the group goes on, so it reads as a wave, not a metronome
      delayChildren: stagger(0.06, { ease: "easeOut" }),
    },
  },
};

const lead = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.23, 1, 0.32, 1] } },
};

const support = {
  hidden: { opacity: 0, y: 6 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.23, 1, 0.32, 1] } },
};

const decoration = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.3 } },
};

<motion.section variants={list} initial="hidden" animate="show">
  <motion.span variants={decoration}>New</motion.span>
  <motion.h2 variants={lead}>Results</motion.h2>
  <motion.p variants={support}>12 images from the last run</motion.p>
  <motion.div variants={support}>Actions</motion.div>
</motion.section>
```

- Each role has its own variant (distance, duration). The stagger only sets when each starts.
- `stagger(0.05, { from: "center" })` radiates from the middle. Use a number index to radiate from
  the item the person acted on (results spreading from the card that produced them).
- Older Motion versions use `staggerChildren: 0.06` instead of `delayChildren: stagger(...)`.
- For long lists, give items after the fifth the same delay as the fifth, so the group never takes
  longer than about 300 ms.

## Together: take the leaving element out of the flow

Neighbours close the gap while the removed item fades, not after.

```tsx
<ul>
  <AnimatePresence mode="popLayout" initial={false}>
    {chips.map((chip) => (
      <motion.li
        key={chip.id}
        layout
        exit={ { opacity: 0, scale: 0.95 } }
        transition={ { duration: 0.2, ease: [0.23, 1, 0.32, 1] } }
      >
        {chip.label}
      </motion.li>
    ))}
  </AnimatePresence>
</ul>
```

Without a library: before running the exit, read the element's offset, give it
`position: absolute` with that `top` and `left` (the parent needs `position: relative`), then
animate it out. Animate the neighbours with FLIP or let them reflow.

The same applies to a card removed from a section on the canvas: the card leaves its slot at once
and the cards after it close up while it travels to the trash.

## Together: crossfade views in a resizing container

The container's height and the content swap are one object: same duration, same easing family.
Inside a jstack panel, read `choreograph.md` "Together" first: panels sequence their views instead.

```tsx
import useMeasure from "react-use-measure";

const [ref, bounds] = useMeasure();
const prevHeight = useRef<number>();

// The fade duration scales with how far the container moves
const fadeDuration = useMemo(() => {
  const MIN = 0.15;
  const MAX = 0.27;
  if (!prevHeight.current) {
    prevHeight.current = bounds.height;
    return MIN;
  }
  const delta = Math.abs(bounds.height - prevHeight.current);
  prevHeight.current = bounds.height;
  return Math.min(Math.max(delta / 500, MIN), MAX);
}, [bounds.height]);

<motion.div
  animate={ { height: bounds.height } }
  transition={ { duration: 0.27, ease: [0.25, 1, 0.5, 1] } }
  style={ { overflow: "hidden" } }
>
  <div ref={ref}>
    <AnimatePresence initial={false} mode="popLayout">
      <motion.div
        key={view}
        initial={ { opacity: 0, scale: 0.96 } }
        animate={ { opacity: 1, scale: 1 } }
        exit={ { opacity: 0, scale: 0.96 } }
        transition={ { duration: fadeDuration, ease: "easeOut" } }
      >
        {content}
      </motion.div>
    </AnimatePresence>
  </div>
</motion.div>
```

- The height uses a strong ease-out and the content a lighter curve from the same family, so the
  swap shows without falling out of step.
- `key` on the child is what tells `AnimatePresence` a view left. A missing key is the first thing
  to check when an exit does not play.
- If the container belongs to a larger component (a drawer), bring that component's own open
  duration in line with this one so the whole reads as one thing.

## Direction-aware steps

```tsx
const [[step, direction], setStep] = useState([0, 0]);
const go = (d: 1 | -1) => setStep(([s]) => [s + d, d]);

const variants = {
  initial: (d: number) => ({ x: `${110 * d}%`, opacity: 0 }),
  active: { x: "0%", opacity: 1 },
  exit: (d: number) => ({ x: `${-110 * d}%`, opacity: 0 }),
};

<MotionConfig transition={ { type: "spring", duration: 0.5, bounce: 0 } }>
  <AnimatePresence mode="popLayout" initial={false} custom={direction}>
    <motion.div
      key={step}
      custom={direction}
      variants={variants}
      initial="initial"
      animate="active"
      exit="exit"
    >
      {content}
    </motion.div>
  </AnimatePresence>
  <motion.div layout>{/* Back and Continue follow the height change */}</motion.div>
</MotionConfig>
```

`custom` goes on **both** `AnimatePresence` and the child. The leaving child reads the latest
direction from `AnimatePresence`; without it, it uses the direction it had when it mounted.

For small containers or similar views, swap the 110% slide for a crossfade with an 8 px shift and a
light blur. The eyes barely move and the change still reads.

## Sequence: one draw after another

```css
.square {
  animation: draw 0.6s cubic-bezier(0.645, 0.045, 0.355, 1) forwards;
}

.checkmark {
  animation: draw 0.4s cubic-bezier(0.645, 0.045, 0.355, 1) forwards;
  animation-delay: 0.5s; /* just before the square's 0.6s ends */
}

@keyframes draw {
  to { stroke-dashoffset: 0; }
}
```

With `pathLength="100"` on both paths, `stroke-dasharray: 100; stroke-dashoffset: 100` hides each
with round numbers. Starting the tick 0.1 s before the square finishes makes the handoff one
gesture.

## Sequence: morph between two rich states with a crossfade

`mode="wait"` is the safe default when a container changes width and height between dense views.
To keep a crossfade anyway:

1. Render the active view twice. Copy A animates only the **enter**. Copy B is
   `position: absolute`, sits at `opacity: 0`, and becomes visible only while **leaving**: its exit
   is a keyframe that starts at `opacity: 1` and fades out.
2. Give the leaving copy its own transform by where the container is going: scale it up if the
   next state is larger and down if smaller, with `scaleX` pulling it toward the centre when the
   container narrows so it does not bleed past the edges.
3. With a handful of states, hard-code these values (and the spring bounce) per pair of states and
   pass them through `custom`. Smaller states get more bounce.

## Carry: steer a shared layout animation through its parent

You cannot shape the path a `layoutId` animation takes, but you can move the container it lands
in.

```tsx
<motion.div
  animate={ { y: 73 } }
  transition={ { delay: 0.13, duration: 0.3, ease: [0.23, 1, 0.32, 1] } }
>
  {selected.map((card) => (
    <motion.div key={card.id} layoutId={card.id}>{card.title}</motion.div>
  ))}
</motion.div>
```

The cards morph into the trash and drop with it. Show the trash's front with a delay timed to when
the cards have almost landed, so they never visibly pass through it.

## Imperative orchestration (`useAnimate`)

Only when several elements coordinate across several events and you need to await completion.

```tsx
const [scope, animate] = useAnimate();
const running = useRef<ReturnType<typeof animate>[]>([]);

function play(steps: ReturnType<typeof animate>[]) {
  running.current.forEach((a) => a.stop()); // never stack sequences
  running.current = steps;
  return Promise.all(steps);
}

const onEnter = async () => {
  await play([
    animate("[data-animate='icon']", { y: -4 }, { duration: 0.3 }),
    ...[...scope.current.querySelectorAll("[data-animate='line']")].map((el, i) =>
      animate(
        el,
        { strokeDashoffset: [1.05, 0] },
        { duration: 0.5, times: [0.7, 0.9], delay: i === 1 ? 0 : 0.04 },
      ),
    ),
  ]);
};

const onPress = () => {
  // A repeat skips the build-up: the same proportions, earlier in the timeline
  play([animate("[data-animate='bg']", { scale: [1, 0.96, 1.02, 1] }, { duration: 0.4 })]);
};

const onLeave = async () => {
  await play([/* reset every element */]);
  startIdle(); // only once the reset has finished
};

function startIdle() {
  // Tracked in `running`, so the next onEnter stops the loop
  running.current = [
    animate("[data-animate='icon']", { y: [0, -3, 0] }, {
      delay: 2.5,
      repeat: Infinity,
      repeatDelay: 6,
    }),
  ];
}
```

- Target elements with `data-animate` selectors inside `scope` instead of keeping a ref for each.
- Await `Promise.all` when durations differ. Awaiting one animation is safe only when all share a
  duration.
- An idle loop like `startIdle` is allowed only where `choreograph.md` "Attention loops" allows it.

Source: adapted from Emil Kowalski's skills choreograph RECIPES, MIT; changed for jstack.
