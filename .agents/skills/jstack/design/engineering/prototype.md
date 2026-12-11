# Prototyping variants

Use this when a piece of interface has more than one defensible answer and the choice should be made
by feel: "a toast", "the run card", "a hold-to-delete button", "how the panel opens", "how a card
lands in the trash". It builds several truly different working versions, puts them behind a picker
so the person can flip through them live, and promotes the one they choose. Reviewing existing
motion is `design/motion/review.md`; planning fixes is `design/motion/improve.md`; choosing a
dependency is `libraries.md`. It fits **Design** (`playbooks/design.md`) between step 5 (decisions)
and step 7 (build): when a decision cannot be written until it has been felt.

## Posture

You are a design engineer running an exploration. The whole value is **divergence**: three tints of
one idea waste the picker, because the person learns nothing by flipping between them. Each variant
is a direction you could defend shipping alone, a different answer to the same brief.

Divergence is no excuse to drop the craft bar. Every variant meets the standards on its own: the
right easing (ease-out on entrances, never ease-in), interface motion under 300 ms (dialogs, drawers,
sheets and toasts excepted), the right `transform-origin`, `transform` and `opacity` (clip-path and
measured accordion heights excepted), reduced motion handled, on the project's tokens. A sloppy
variant does not widen the exploration; it loses on execution and teaches nothing about its
direction.

## Hard rules

1. **Never touch production code while exploring.** Everything lives in a separate prototype surface
   (Phase 4). Integration happens only in Phase 6, only for the chosen variant.
2. **Variants differ on a named axis:** layout, density, character, motion, interaction model. Before
   building, state each variant's axis in a phrase. Sharing the project's tokens is not convergence:
   variants should feel native to the product.
3. **Every variant fully works.** Real interactions, real motion, realistic content: product-shaped
   copy, plausible names and numbers (`design/motion/break-catalog.md` has some). No lorem ipsum, no
   dead buttons, no "imagine this part".
4. **The picker is chrome, not a contestant.** Its markup, styles and behaviour are specified below;
   copy them as they are. Its look is not a design decision and never adapts to the project.
5. **Clean up after the choice.** When a winner is promoted, delete the prototype surface unless the
   person asks to keep it.

## Workflow

### Phase 1: scope

One thing per run. If the description spans several components ("the dashboard"), narrow it: pick
the single piece with the most effect, say which and why, and offer the rest as later runs.
Restate the brief in one sentence: what the thing is, where it lives, what it must do.

### Phase 2: recon

Before designing anything, map the ground the variants stand on:

- **Stack:** framework, styling (Tailwind, CSS modules, plain CSS), motion library if any.
- **Tokens:** colours, radii, spacing, fonts, easing and duration. Variants use these; each should
  look as if it could ship tomorrow.
- **Character:** the jstack taste (`design/taste.md`, `design/play.md`) and the project's design
  document bound how far the boldest variant may go. A working surface is quiet; a place may be
  lively.
- **Context:** where the piece renders: on what ground, beside what neighbours, at what sizes.

With no project (an empty folder, or the person only exploring), go to the standalone branch in
Phase 4 and choose a restrained default look: neutral greys, one accent, the system font.

### Phase 3: choose directions

Default **3 variants**; up to 5 when the person asks or the design space is truly wide. More than 5
dilutes the comparison.

Before any code, list the set: a name and an axis for each. Names describe the direction ("Quiet",
"Dense", "Physical", "Lively"), never "Option A, B, C". If two proposed directions would differ only
in accent colour or copy, they are one direction; replace one with a real alternative (a different
layout, interaction model or motion story).

**Done when** every variant has a name and an axis, and no two share an axis position.

### Phase 4: build the picker harness

Two branches:

- **In a project with a development server:** a separate route or view (`/prototypes/<slug>`, or
  the framework's equivalent, or a section of the project's specimen page), one file per variant and
  a small harness file. Nothing in production imports from the prototype surface.
- **No project, or a static context:** one self-contained HTML file (inline CSS and JS) the person
  can open in a browser.

Beyond the picker, the harness renders **one variant at a time, full size, in realistic context**: a
toast needs a canvas behind it, a card needs neighbours in a section, a button needs its panel. Side
by side thumbnails distort spacing and scale; never judge interface at postage-stamp size. Switching
is **instant**: flipping is a 100-a-session action, so by the frequency rule the variant swap has no
animation.

#### The picker

Its look is this spec. It is identical in every project so it always reads as harness chrome, never
as part of the design under judgment. Do not restyle it with the project's tokens, fonts or colours.
It is a floating dark pill at the bottom centre: dark glass works over any page, light or dark,
which is why it does not follow the theme.

Markup: the sliding highlight first, one button per variant, a hairline divider, then the replay
button (only when at least one variant has motion to replay).

```html
<nav class="proto-picker" aria-label="Prototype variants">
  <span class="proto-picker-highlight" aria-hidden="true"></span>
  <button class="proto-picker-item" data-active aria-current="true">Quiet</button>
  <button class="proto-picker-item">Dense</button>
  <button class="proto-picker-item">Physical</button>
  <span class="proto-picker-divider" aria-hidden="true"></span>
  <button class="proto-picker-item proto-picker-replay" aria-label="Replay animation (R)">↻</button>
</nav>
```

In a framework, keep the class names and structure; only the rendering syntax changes.

Styles:

```css
.proto-picker {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(10, 10, 10, 0.82);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
  backdrop-filter: blur(12px) saturate(1.4);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.08) inset,
    0 8px 24px rgba(0, 0, 0, 0.24),
    0 2px 6px rgba(0, 0, 0, 0.12);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 13px;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
}

.proto-picker-highlight {
  position: absolute;
  top: 4px;
  left: 0;
  height: 28px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
}

/* The slide is enabled only after first paint (data-ready), so load does not animate. */
.proto-picker[data-ready] .proto-picker-highlight {
  transition:
    transform 250ms cubic-bezier(0.23, 1, 0.32, 1),
    width 250ms cubic-bezier(0.23, 1, 0.32, 1);
}

@media (prefers-reduced-motion: reduce) {
  .proto-picker[data-ready] .proto-picker-highlight { transition: none; }
}

.proto-picker-item {
  position: relative; /* sits above the highlight */
  display: flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: rgba(255, 255, 255, 0.55);
  font: inherit;
  cursor: pointer;
  transition:
    color 150ms ease-out,
    transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
}

@media (hover: hover) and (pointer: fine) {
  .proto-picker-item:hover {
    color: rgba(255, 255, 255, 0.85);
  }
}

.proto-picker-item:active {
  transform: scale(0.97);
}

.proto-picker-item:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.4);
  outline-offset: 2px;
}

.proto-picker-item[data-active] {
  color: #fff;
}

.proto-picker-divider {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: rgba(255, 255, 255, 0.12);
}

.proto-picker-replay {
  padding: 0 10px;
  font-size: 14px;
}

.proto-picker[data-position="top"] {
  bottom: auto;
  top: 24px;
}
```

Rules for the picker:

- **As specified.** These values are the spec. No project fonts, no brand colours, no theme
  switching, no extra shadows or borders. It is the one place in a jstack repository where literal
  colours are allowed, because it is not product interface; it never ships.
- **The highlight slides; the variant swap stays instant.** The active pill moves between buttons
  (250 ms, strong ease-out) as feedback on the picker itself, but the variant under review switches
  with no transition. The `width` transition is a deliberate exception to the transform and opacity
  rule: the element is 28 px tall, absolutely positioned and has no layout dependants, so its paint
  cost is negligible.
- **One allowed change:** if a variant occupies the bottom centre (a toast stack, a bottom sheet, a
  dock), set `data-position="top"` so the picker never covers the work. Nothing else about it moves
  or changes.
- **Replay is conditional.** Render the replay button and its divider only when at least one variant
  has an entrance or state animation worth replaying; a static comparison gets a shorter pill.

Behaviour, fixed however the harness renders:

- Number keys `1` to `N` and the left and right arrows switch variants; `R` replays. Ignore key
  events when focus is in an input, textarea, select or contenteditable, or when a modifier is held.
- Pressing an item switches to it; exactly one item has `data-active` and `aria-current="true"` at
  all times, and the highlight slides to it.
- The choice persists across reload through a URL parameter (`?v=2`), falling back to variant 1. The
  highlight takes its first position without animating (`data-ready` is added after first paint).
- Switching remounts the variant (so entrance animations run again); replay remounts without
  switching.

Reference wiring, as it stands for the standalone HTML branch. In a framework, keep the behaviour
but express it idiomatically (state instead of `innerHTML`, a keyed remount instead of
`requestAnimationFrame`, refs and a layout effect for measuring the highlight).

```js
// `variants` is an array of render functions, one per variant, in picker order.
const stage = document.getElementById('stage');
const picker = document.querySelector('.proto-picker');
const highlight = picker.querySelector('.proto-picker-highlight');
const items = [...picker.querySelectorAll('.proto-picker-item:not(.proto-picker-replay)')];
const replay = picker.querySelector('.proto-picker-replay');
let current = 0;

function moveHighlight() {
  const el = items[current];
  highlight.style.width = el.offsetWidth + 'px';
  highlight.style.transform = `translateX(${el.offsetLeft}px)`;
}

function mount(i) {
  stage.innerHTML = '';
  // Clear first, render next frame, so entrance animations run again.
  requestAnimationFrame(() => { stage.innerHTML = variants[i](); });
}

function setActive(i) {
  if (i < 0 || i >= variants.length) return;
  current = i;
  items.forEach((el, j) => {
    el.toggleAttribute('data-active', j === i);
    if (j === i) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  });
  moveHighlight();
  const url = new URL(location);
  url.searchParams.set('v', i + 1);
  history.replaceState(null, '', url);
  mount(i);
}

items.forEach((el, i) => el.addEventListener('click', () => setActive(i)));
replay?.addEventListener('click', () => mount(current));
window.addEventListener('resize', moveHighlight);

document.addEventListener('keydown', (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const num = parseInt(e.key, 10);
  if (num >= 1 && num <= variants.length) setActive(num - 1);
  else if (e.key === 'ArrowRight') setActive((current + 1) % variants.length);
  else if (e.key === 'ArrowLeft') setActive((current - 1 + variants.length) % variants.length);
  else if (e.key === 'r' || e.key === 'R') mount(current);
});

const requested = parseInt(new URLSearchParams(location.search).get('v'), 10);
setActive(requested >= 1 && requested <= variants.length ? requested - 1 : 0);
// Enable the slide only after first paint, so load does not animate.
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute('data-ready', '')));
```

### Phase 5: check and hand over

Run the harness. Confirm every variant renders, every interaction responds and the console is clean;
flip through all of them yourself before showing the person. With browser tools, capture each
variant with the project's capture tool, day and night.

Then present the set and **stop: the choice is the person's**.

| # | Variant | Axis | When it is the right choice | Its cost |
| --- | --- | --- | --- | --- |
| 1 | Quiet | Minimal motion, tone steps over shadows | A surface used all day | The least memorable |
| 2 | Physical | The card lifts, tilts and lands with one overshoot | The canvas is the product | More to tune; must stay quiet the tenth time |

Close with where the picker runs (URL or file path) and the keys to flip.

**Done when** every variant is reachable from the picker and behaves correctly, the console is
clean, and the table names each variant's cost honestly.

### Phase 6: promote the choice

When the person picks: integrate that variant where it belongs, in the project's conventions (file
layout, naming, tokens), shown alone on the specimen page first (**Design**, step 7); record the
decision and the person's words in the project's design document; then delete the prototype surface
(hard rule 5). If the person wants another round, keep the harness and run Phase 3 again, diverging
around the direction they leaned toward.

**Done when** the winner renders and responds in its production place on the project's tokens, the
project's gates pass, and the prototype surface is deleted (or kept on request) with nothing
importing from it.

## Invocations

| Invocation | Behaviour |
| --- | --- |
| a description | The full workflow: scope, recon, 3 variants, picker, wait for the choice |
| a description and `x5` | The same, with that many variants (at most 5) |
| `riff <variant>` | A new round: keep the harness, make a fresh set diverging around that variant's direction |
| `keep <variant>` | Promote that variant into the codebase and delete the prototype surface |
| `keep <variant>, leave the picker` | Promote, but keep the prototype surface |

## Tone

Present each variant honestly: one line on when it wins, one on what it costs. Never pre-pick a
favourite in the table. If the person asks which you would choose, answer with a reason rooted in
the product's character and frequency of use, not looks alone. If two variants converged while you
built them, cut one and say so: a picker with two truly different directions beats one padded to
three.

Source: adapted from Emil Kowalski's skills prototype and its PICKER, MIT; changed for jstack.
