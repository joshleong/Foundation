# Less and more: how far to push

Use this when a surface is the wrong intensity: cluttered (distil it), too loud (quiet it), flat
where it matters (make one part bolder), correct but lifeless at a moment that deserves more
(delight), or technically ordinary where the product could feel exceptional (push it further).
Every one of these is judged for an application a person uses all day: what charms once grates on
the hundredth use, and what is exciting on a page is noise in a tool. `design/taste.md` sets the
house position (quiet at rest, alive in use; thoughtful detail over effect; one real delight per
surface) and `design/play.md` holds delight's own rules.

## Which way

Name the problem before choosing the direction. Squint at the capture:

| What you see | Direction |
|---|---|
| Many things compete; nothing leads; a wall of options | **Distil** |
| Saturated colour, heavy weights, motion everywhere, effects | **Quieter** |
| One region opts out of the system's strongest moves and reads as an afterthought | **Bolder**, scoped to that region |
| Correct and clear, but a meaningful moment (first success, a completed run, recovery) passes unmarked | **Delight**, at that moment |
| The fundamentals hold, and one interaction could feel far better than the category expects | **Push further** |

The intensity budget follows frequency. A control used fifty times an hour gets certainty and
speed, no flourish. A milestone reached once a week may get a moment. A screen a person lives in
gets the quietest chrome and the richest object.

## Distil

Strip the surface to its essence. Remove what does not earn its place: redundant elements,
repeated information, decorative noise, complexity that is only cosmetic.

**Find the sources of complexity:**

- **Too many elements:** competing buttons, redundant information, visual clutter.
- **Too much variation:** too many colours, sizes, weights and styles with no purpose.
- **Information overload:** everything visible at once, nothing disclosed progressively.
- **Visual noise:** borders, shadows, backgrounds and decorations that carry nothing.
- **Confused hierarchy:** no telling what matters most.
- **Feature creep:** too many options, actions or paths forward.

**Find the essence:**

- What is the primary goal here? There should be one.
- What is necessary, and what is nice to have?
- What can be removed, hidden or combined?
- What is the 20 % that delivers 80 % of the value?

If any of these is unclear from the code and the product, do not guess; ask. Simplicity is not
removing features; it is removing obstacles between people and their goals.

**Plan the edit:** the core purpose; the essential elements; what can wait behind a disclosure;
what can be combined. Expect to say no to good ideas to make room for great execution.

**Simplify across these dimensions:**

- **Information architecture:** cut secondary actions and repeated information; hide complexity
  behind clear entry points (a fold, a menu, a step-through); merge similar buttons; one primary
  action, a few secondary, the rest tertiary or hidden; say each thing once.
- **Visual:** one or two decorative colours plus neutrals, not five to seven, keeping the semantic
  state colours each paired with a non-colour cue; one family, three or four sizes, two or three
  weights; remove borders, shadows and backgrounds that serve no hierarchy or function; flatten
  structure and never put a card inside a card; use spacing and alignment instead of cards for
  basic layout; one spacing scale.
- **Layout:** a simple flow where a complex grid adds nothing; secondary content moved inline or
  behind a toggle; one alignment kept; room to breathe where the content is sparse.
- **Interaction:** fewer choices; smart defaults that make the common choice automatic; inline
  editing instead of a modal flow; fewer steps; one obvious next action.
- **Content:** cut filler, not meaning; active voice; plain words; scannable structure; nothing a
  heading already said (`design/craft/words.md`).
- **Code:** remove dead styles, unused components and orphaned files; flatten component trees;
  merge similar styles; ask whether a component needs twelve variants or whether three cover 90 %
  of uses.

**Do not:**

- remove necessary functionality (simple is not feature-less);
- sacrifice accessibility (clear labels and accessible names stay);
- make things so plain they are unclear (mystery is not minimalism);
- remove information people need to decide;
- remove hierarchy entirely (some things should stand out);
- oversimplify a complex domain (match the complexity to the task's real complexity). In
  `design/taste.md`'s words: restraint that removes the product is a failure; quiet chrome and a
  rich object.

**Verify:** tasks complete faster; less to hold in mind; every necessary feature still reachable;
hierarchy clearer; the surface lighter to load and render. If features or options were removed,
write down why, give them another way in if they still matter, and note what feedback to watch.

## Quieter

Quiet is harder than loud; subtlety needs precision. Lower the intensity of a surface that is too
loud, aggressive or tiring without losing its character or making it generic. In a tool, quieter
means less noise: fewer background accents, flatter containers, less colour, less motion. The tool
should disappear further into the task.

**Find the sources of intensity:** saturated colour; extreme contrast juxtaposed everywhere; too
many bold, heavy elements competing; too much or too dramatic motion; too many decorations and
patterns; everything large with no hierarchy. Then understand the context: what the surface is for,
who uses it, what already works, and what must survive. If unclear, ask.

Quiet is not generic. Generic quiet is grey text on white, one sans at one weight, and a grid of
identical cards; restraint still has a point of view.

**Plan:** which colours desaturate or move to restrained tones; which few elements stay strong and
which recede; what goes entirely; how quality shows through restraint.

**Refine:**

- **Colour:** move from full saturation toward 70 to 85 %; replace bright colours with muted ones;
  fewer colours used more deliberately; neutrals do more of the work and colour becomes the accent
  (about 10 % of the surface, and under the house's 5 % of coloured pixels on a working screen);
  high contrast only where it matters; tinted greys instead of flat grey where it adds depth
  without loudness; never grey text on a coloured ground (use a darker shade of that colour).
- **Weight:** lower font weights (900 to 600, 700 to 500) and sizes where fitting; hierarchy by
  weight, size and space instead of colour and boldness; more room; thinner, fainter or no
  borders.
- **Simplify:** remove gradients, shadows, patterns and textures that serve no purpose; simplify
  extreme radii and custom shapes; flatten layering; remove blur, glow and stacked shadows.
- **Motion:** shorter distances (8 to 16 px instead of 40); gentler easing (an ease-out curve, never
  bounce or elastic); keep functional motion and remove flourishes; remove an animation entirely if
  it carries nothing (`design/motion/`).
- **Composition:** smaller jumps between sizes; rogue elements brought back onto the grid; spacing
  evened into one rhythm.

**Do not:** make everything one size and weight; remove all colour (quiet is not greyscale); remove
all character; weaken affordances; make everything small and light (some anchors are needed).

**Verify:** still easy to use; still distinctive; easier to read for a long session; restrained, not
absent.

## Bolder, scoped

"Bolder" in an existing product is almost always about one part: a panel, a header, a figure, an
empty state that the rest of the system has outgrown. Raise that part to the conviction the rest
already implies, without rebuilding anything the request did not name. The reflex answer, more
effects, is the opposite of bold; reject it first.

**Scope is sovereign.** "Everything else stays" is literal. Touch only the named target. Do not
restyle its neighbours, migrate the screen to a new idea, or add colours, faces, radii, shadows or
system primitives the surface does not own. If the system cannot express the direction, do not
widen it on your own: ask, naming the exact addition and the job it would do.

**Why it reads flat.** A flat region usually lacks what its neighbours already solved. Look at what
the rest of the product does that this part does not: the figure role at full strength, the
structural devices that carry meaning, the object drawn rather than described, the density. A flat
region typically opts out of the system's own strongest moves. The reliable fix brings it up to the
level its neighbours reach, in the system's own vocabulary.

**The amplification:**

- **Amplify what the system owns.** Its type scale, its figure role, its signature move, turned up
  for this region, not invented for it. The bolder version looks more like the same product.
- **Keep the content true.** Existing claims and data stay unless the person supplies new ones.
  If real data is essential to the direction and missing, ask for it.
- **Commit, then clarify.** Half-measures read as noise. Make the one decisive move completely,
  then quiet everything around it so the move is legible. If every element got louder, the region
  got flatter.
- **Give it its own rhythm.** The target reads as a peak in the screen, a shift in density or scale
  from what surrounds it.

**The skeleton test.** Strip the words from the planned region and study the bare structure. Does
it still say what this region is and why it matters, through hierarchy and the system's devices
alone? If it works only once the words return, the boldness is in the text size, not the design.
A placeholder for a picture names a job and the real thing that fills it, never a decorative stock
image.

**Before finishing:** everything outside the target unchanged; no new colour, face or primitive
without being asked; every behaviour the region carried still works the same; it is the same
product, only more sure of itself.

## Delight

Make the experience memorable at moments that earn it. Delight is not a layer of generic whimsy; it
is the product's character shown through a useful interaction, a humane response or an unexpectedly
considered detail. In a tool, delight concentrates at first use, completion, recovery and mastery;
reliability carries everything else. `design/play.md` holds the house rules (one real delight per
surface, earned by an action).

**Find the opportunity.** Look at the target, the design document, the product's voice, how often
the moment repeats, and its emotional context:

- effort worth acknowledging (a long run finished, a model that now fits);
- a wait that can become informative;
- an empty or first-use state that can orient;
- an error or recovery that needs empathy;
- an interaction whose physical or verbal response could express the product;
- a capability people might enjoy discovering.

Do not manufacture a celebration for an ordinary click. Ask only when the product's emotional range
or the stakes cannot be inferred.

**One delight thesis.** In one sentence, what the person should feel and why that feeling belongs
to this product. Then choose the smallest system that delivers it:

- a distinctive response to a meaningful action;
- product language that clarifies while carrying voice;
- a transition with a recognisable material behaviour (weight, landing, somewhere a deleted thing
  went);
- a drawing, sound, haptic or environmental detail from the product's own world;
- a discovery that reveals real utility.

Derive it from the product's mechanism and look, not from a stock catalogue.

**Build for the moment:**

- **Success:** match the response to the effort and the consequence. A milestone can expand; a
  routine save should simply feel certain.
- **Waiting:** truthful progress, useful context, or the work itself visibly moving. Never fake
  work or delay completion to stage a flourish.
- **Empty and first use:** the next action clear first, personality after.
- **Error and recovery:** the problem and the recovery first. Warmth may lower stress; jokes must not
  trivialise loss, money, privacy or blocked work.
- **Repetition:** still satisfying after the hundredth use. Variation helps only while it stays
  predictable enough to trust.
- **Discovery:** reward curiosity without hiding a required function.

The words use the product's language. Generic whimsy is worse than neutral clarity.

**Protect the experience.** Delight must not delay, block or hide the task; override platform
conventions or accessibility; add unrequested claims; play sound without consent or ignore mute;
become mandatory, unskippable or tiring on repeat; or cost more (dependencies, assets) than the
moment is worth. Authored motion follows `design/motion/`. Respect screen readers, keyboards, touch,
localisation and culture. A loop that is not essential stops when hidden. Celebration scales with
frequency and consequence.

**Verify:** specific enough that a neighbouring product could not use it unchanged; it improves
understanding, confidence, motivation or recovery; the interface stays fast and obvious without it;
repetition does not turn charm into friction; muted, keyboard, touch and localised paths work.

## Push further

This has the highest chance of misfiring. It is about making an existing feature feel exceptional
in how it behaves, not about changing what the product does (real-time collaboration, offline
support or new back-end capability are product decisions, and a `feature`).

**Context decides what exceptional means.** A particle system on a settings page is embarrassing.
A settings page with instant, optimistic saves and clear state transitions is exceptional. For an
app used all day, the target is almost always how it feels under the hand:

- **Functional UI:** a dialog that grows from the button that opened it; a table that renders
  100,000 rows at 60 frames a second; validation that answers as you type; drag and drop with weight
  and a landing.
- **Performance-critical UI:** a search that filters 50,000 items without a flicker; a complex form
  that never blocks the main thread; an editor that processes in near real time. The interface just
  never hesitates.
- **Data-heavy UI:** canvas or WebGL rendering for large data; animated transitions between data
  states; graph layouts that settle naturally.
- **Visual surfaces** (a viewport, a twin, a sample scene): shaders, lighting, physically plausible
  motion, where the object is the product.

The common thread: the implementation goes beyond what people expect of an app of this kind, and
the technique serves the experience.

**Propose before building.**

1. Think through two or three directions: different techniques, levels of ambition and looks. For
   each, describe what it would look and feel like.
2. Get the person's pick before writing code. Put each direction's description and its trade-offs
   (platform support, performance cost, complexity) inside the option itself, with the question
   tool `harness.md` names, so the person chooses between things they can read.
3. Build only the direction the person confirms.

**The toolkit, by what it achieves:**

- **Continuity between states:** the View Transitions API (same-document in all current browsers)
  for shared-element morphs; `@starting-style` to animate from `display: none`; spring physics
  (mass, stiffness, damping) from the project's motion library or a small solver.
- **Beyond CSS:** WebGL for shaders, post-processing and particles; WebGPU behind feature detection
  plus a `navigator.gpu.requestAdapter()` null check, always with a WebGL2 fallback; Canvas 2D and
  OffscreenCanvas in a worker for custom rendering off the main thread; SVG filter chains for
  organic distortion.
- **Data that feels alive:** virtual scrolling for tens of thousands of rows; GPU-rendered charts
  where the DOM or SVG cannot keep up; animated transitions between chart states.
- **Complex properties:** `@property` to animate typed custom properties; the Web Animations API
  for cancellable, reversible sequences.
- **Performance:** Web Workers for heavy computation; OffscreenCanvas; WebAssembly for
  computation-heavy work (geometry, codecs, physics).
- **The device:** Web Audio for feedback only after a person's gesture and opt-in; device APIs only
  with permission and sparingly.

**Discipline.**

- **It must degrade well.** The experience without the technique must still be good; detect support
  and fall back.

```css
@supports (animation-timeline: scroll()) {
  .timeline-progress { animation-timeline: scroll(); }
}
```

```javascript
if ('gpu' in navigator && await navigator.gpu.requestAdapter()) { /* WebGPU */ }
else if (canvas.getContext('webgl2')) { /* WebGL2 fallback */ }
/* and a version without either that still works */
```

- **Performance rules:** 60 frames a second, and simplify if it drops under 50; start heavy
  resources (WebGL contexts, WebAssembly modules) only when needed; pause what is off screen;
  measure on a mid-range machine, not only the development one (`design/craft/performance.md`).
- **The last 20 %:** the easing of a spring, the offset in a stagger, the secondary motion that makes
  a transition feel physical. Do not ship the first version that works; ship the one that feels
  inevitable.

**Never:** ship effects that stutter on mid-range hardware; use a new API without a working
fallback; add sound without opt-in; use technical ambition to hide weak fundamentals (fix those
first with the other files in `design/craft/`); layer several competing exceptional moments.

**Verify in the running product,** because an effect that technically runs can still stutter, ease
wrongly or land on the wrong frame. Then four tests: show it to someone who has not seen it (do
they react?); take it away (does anyone miss it?); run it on the slowest supported machine (still
smooth?); and ask whether it fits this product and its people.

When the intensity is right, finish with `design/review/polish.md`.

Source: adapted from impeccable reference/distill.md, reference/quieter.md, reference/bolder.md, reference/delight.md and reference/overdrive.md, Apache-2.0; changed for jstack.
