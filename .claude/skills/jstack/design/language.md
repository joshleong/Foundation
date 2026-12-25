# A design language that holds

Read this when a project's design language is being set up, extended or audited, when a value the
tokens lack is needed, and after every correction a person makes by hand. A language written as
prose holds only as long as someone remembers it. The families of value that have a test hold; the
ones that only have a sentence drift, surface by surface, and a person ends up correcting the same
fault on the fifth surface that they corrected on the first. These twelve rules turn a language
into tokens, components, tests and critique passes, so a rule given once is applied the next time
without anyone remembering it.

They come from an audit of one product's language over 700 commits, in which the owner made 132
corrections by hand. The one family with a failing test (colour) held. Every family without one
drifted: hundreds of spacings off the scale, dozens of type sizes, fifty-odd z-index values for a
layer order written as a sentence, eighteen button heights for two height tokens, forty-six ways of
saying a thing is picked. Most corrections fell into a few classes a machine can see. The classes,
and where each is now caught, are at the end of this chapter.

The project names its own token file, specimen page, test runner and gates in `project.md`. This
chapter says what must exist; `project.md` says where it is.

## The rules

### 1. Every family of value has a ratchet

Colour is not the only family. Spacing (padding, margin, gap), type size, line height, radius,
shadow, blur, duration, easing, z-index, ring and line weight, and control height each get a token
scale and a test that fails on a new raw value.

- **The ratchet test** parses every style declaration in the component code (not the token file),
  counts the raw values of the family that are not a token and not a step of the scale, and fails
  when the count goes above a ceiling written in the test. The ceiling is today's count. It only
  goes down: a change that cleans a file lowers it in the same commit.
- **An allowlist with reasons.** A raw value that must stay (a third-party widget's override, a
  print rule) is listed by file and value with one line on why. A list without reasons is a
  second ceiling.
- **Decide the scale before the ratchet bites.** Count what the work keeps reaching for. If one
  off-scale value is the commonest (6 px of space, a 15 or 18 px type size, a 2 px radius), either
  the scale is missing a step or a rule is missing. Add the step, named for its role, or rule it
  out and say what to use instead. Then the ratchet holds the decision.
- **Clean the largest files first.** Raw values cluster: in the audited product three files held
  half of every family.
- **Close the custom-property loophole.** A raw-colour lint that skips every `--*:` declaration
  lets any non-token stylesheet define a second palette without tripping the test. Only canonical
  token and theme files may bind raw colours to custom properties; custom-property colour
  declarations in every other stylesheet get their own ratchet (`externalTokenColors`).
- **Ratchet the cascade itself.** Track global stylesheet count (target two: one token sheet and
  one base sheet), global selector collisions (target zero), unresolved `var(--*)` names (target
  zero), `!important` declarations and `backdrop-filter` count alongside raw values. When global
  sheets accumulate in append-only layers, rules fight by load order instead of tokens.

### 2. The layer order is tokens

Name every layer once, in order, as a token (`--z-<layer>`), and use only those. The layer order is
written as a list in the project's design document and shown on the specimen page as a stack. A
raw z-index in component code is a lint failure. Inside one component a small local scale (1, 2, 3)
is allowed; it never reaches across components. Two unrelated layers sharing one number (a sign-in
screen and a notification bell both at 900) is the fault this rule exists for: whichever is
declared later wins, and that changes when a file moves.

### 3. One drawing for what is picked, one for keyboard focus

- **What is picked** is a token family (ring weight, ring ink, the faint pick tint) and one shared
  primitive that draws it. A component never draws its own ring. The ring is 1 px, drawn once on
  the thing's own lines, in the thing's shape, the same on every kind of thing (`tables.md`, What
  is picked).
- **Keyboard focus** is a second family (focus weight, focus ink, focus offset) and one primitive,
  shown with `:focus-visible`. A rule that removes an outline names its replacement in the same
  rule.
- **Never both on one thing.** A picked thing that also has focus shows the pick; focus moves to it
  without a second ring.
- **These are what the language needs, not a claim that the project has them.** Look first:
  `project.md` and the project's design chapter say which of the shared drawing, the tokens, the
  lint and the browser check exist. Where one is missing and several components each draw their
  own ring, the change either builds the shared drawing first or, at the least, puts every ring
  it touches on the same tokens and adds no new drawing.
- **A lint should hold it:** any outline, border or ring-shaped shadow in a selector for a picked,
  current, chosen or focused state that does not name the family's tokens fails.
- **The ring's ink is not the text's ink.** In every theme the ring's colour differs from body ink
  by a visible step. At night it is easy to make both near-white; then weight is all that tells a
  ring from a stroke.
- **Chosen is not picked.** An option chosen in a control (a segment, a chip group, a row in a
  picker) is a full fill. A thing picked on a surface to be acted on wears the ring. Neither is a
  side line.

### 4. Chrome is a component

A card's bar, its tray line, an icon button, a menu and the way back from an overlay are shared
components with tokens for their measures (bar height, tray line height, icon button size, the
linger before chrome leaves). Every kind of card renders its chrome through them. "The same as the
reference card" is a test, not a look: put one of each kind on a surface, bring each one's chrome
out, and assert its bar and tray heights, button size and icon colour equal the reference card's.
Every menu goes through the one menu component; a lint allows its role only there, or on a short
allowlist with reasons.

### 5. Every pressable thing is at least 24 px on screen

24 by 24 px for a pointer (WCAG 2.2 target size, minimum), 44 by 44 on a coarse pointer, at every
zoom the canvas shows it. On a canvas the size on screen is the drawn size times the zoom: a close
button that is 26 px at full size is 8 px at 30 %. Where the drawing is smaller, a hit pad (an
invisible pseudo-element inset to the minimum) makes the target. A lint fails a pressable selector
that declares a smaller box without one. The geometry check (rule 6) measures the hit box on screen
at the zooms the canvas shows controls.

### 6. Geometry is checked by machine before a person looks

One browser check walks the specimen page and a seeded working surface at each width the project
names (a panel: 260, 400 and 560 px) and at two zooms, and for every visible button, control with a
button role, menu item and input asserts:

- its box lies inside its scroll container and inside the viewport;
- the element found at its own centre (`elementFromPoint`) is itself or inside it, so nothing
  covers it;
- its hit box on screen is at least the minimum of rule 5.

Clipped and covered things are the commonest fault a person finds by eye and the easiest for a
machine to find. Intersect each control's bounding box with every `overflow` clipping ancestor
before checking overlap or `elementFromPoint`, so an offscreen item scrolled inside a horizontal
strip is not reported as covered. In a multi-width capture script, reset the viewport to desktop
width before clicking a desktop-only theme toggle, or dark-mode captures silently stay light. The
check runs before any picture is shown to a person, and in the project's continuous checks where it
has them.

### 7. The skill uses only the scale's numbers

A chapter, a playbook or a project's design document that says "15 px", "18 to 22" or "24 px"
either names a step that is in the scale or adds the step to the scale in the same change. A
number in the guidance that the tokens cannot express is a raw value waiting to be written. The
chapters in `design/` use the default scale below; a project's scale replaces it step for step,
and `project.md` says which of its tokens each role is.

### 8. Reduced motion stops loops

The global reduced-motion rule sets the iteration count to one as well as the duration to near
zero; a duration alone leaves an infinite animation cycling every millisecond, a phase that jumps
each frame instead of a stop. A loop that is the only sign of work (a live dot, a running bar)
keeps a still mark in its place. Script-driven motion (a frame loop, a spring, an animation
library) reads the preference itself or goes through a component that does. Every infinite
animation is listed by a test with the rule that stops it. Durations and easings are tokens with a
ratchet (rule 1). The motion rules themselves are `motion/principles.md` and `motion/standards.md`.

### 9. Every specimen in every theme at once

The specimen page renders each specimen in each theme it can be in, side by side (day, night, and
any other the project has), so one picture shows them all and a theme is never checked by turning a
switch and remembering the last one. A unit test holds the tone steps between surfaces (page,
sheet, well, card, carrier): the contrast between neighbouring surfaces is at least a set minimum
in every theme, not only text on surfaces. Every colour, shadow and glass token has a value for
every theme, or a written rule (night lifts by tone, not by shadow).

### 10. Every token name resolves

A test checks that every `var(--x)` in component code names a token, a custom property declared in
the same file, or one on a short list set from script. A name that resolves to nothing is not a
harmless fallback: inside a shorthand (`font`, `border`, `background`) it makes the whole
declaration invalid at computed time, and the element quietly takes its parent's value
(`css-traps.md`). Older alias names are migrated to the canonical ones and removed; an alias that
means something other than its name (an "accent" that is ink) is removed before it is used again.
Near-identical tokens (two colours a few units apart) are merged or given distinct jobs.

### 11. Each kind of surface has a job list

Before a kind of surface is built, its job list is written: what a person expects from a thing of
that kind, the whole of it, most frequent first. The feature playbook reads it; the critique walks
it (`critique.md`, Do the whole job on it). A job the surface cannot do is built or named as
missing, on screen and in the project's list of known gaps. The lists below are the starting
point; a project adds its own kinds.

### 12. A reviewer's rule is pulled out the same day

When a person corrects a surface, three things happen in the same change as the fix:

1. **Find every other place the same fault shows** and fix them together. Search by the selector,
   the component, the token or the look, not only the surface the person named.
2. **Write the general form** into the chapter for that kind of surface (or this one), and the
   person's words, dated and quoted, into the project's record of reviews.
3. **Add its check:** a token, a test, or a critique pass that would have caught it. A rule with no
   check is a sentence, and sentences drift.

A design document that grows as a log of reviews stops being read: the rule stays in the row for
the one surface it was said about, and the next surface is built without it. Keep the language
(principles, scales, surfaces, components with their measures, interaction rules) short enough to
read in one sitting, with each rule once and each rule pointing at the token, test or pass that
holds it. When a rule is replaced, delete the superseded rule and move dated pass history into a
separate archive file so no reader hits contradictory instructions in the active document. Keep
the record (dated rows) apart, and let each row name the rule it became or say why it stayed local.

## The default scale

The chapters' numbers are these steps. A project's tokens replace them; `project.md` maps each role
to its token.

| Family | Steps |
|---|---|
| Space | 2 (hairline corrections only), 4, 8, 12, 16, 24, 32, 48 |
| Type size | 11 (labels, meta, the floor for anything read), 12 (rows, controls), 13 (body, titles on a card), 14 (pressed words, body in prose), 16 (a region's title, the lead), 20 (figures), 24 (a hero figure), 32 |
| Weight | regular and semibold; bold only for a table's header |
| Line weight | 1 (hairline, the pick ring), 1.5 (a guide, a wire at rest), 2 (a wire holding a value, a header rule, the focus ring) |
| Radius | by role: control, card face, carrier (face plus its inset), pane, pill; nothing in between |
| Control height | 24 (a head button, a compact row), 28 (a pressed tool, a pill), 32 (a control, the one action) |
| Hit size | 24 with a pointer, 44 with touch, gap 8 between touch targets |
| Icon | 14 beside 12 and 13 px text, 16 beside 14 and 16 |
| Duration and easing | the project's motion tokens; the defaults are `motion/standards.md` |
| Layers | ground, wires, cards, lifted, chrome, panes, menus, overlays, dialogs, notices, the top (sign-in, updates); a project names its own, in order |

## Job lists for the common kinds

| Kind | A person expects |
|---|---|
| Table | Enter and edit in place; pick a cell, row, column and blocks of each; copy, cut, paste and fill, to and from a spreadsheet app; sort; filter (hides, says how many); totals and functions; a reference to another cell or table; insert, move, resize and delete rows and columns; a header row; types per column; marks (conditional formatting); undo; the keyboard for all of it (`tables.md`) |
| List | All of it, in order, with the person's own order kept first; a filter or search past about twenty items; what a press does said by where it opens; never a second list of the same things on screen |
| Picture | Fit whole or fill; crop; stack with others of its kind and lift one off; open large and come back; who put it here |
| Note or text | Write in place; format from its tray; paste with and without formatting; a note left on another card travels with it |
| Conversation | Turns typeset (the ask, the work and the answer look different); the box you write in at its foot; words, voice and a dropped picture; who said each thing |
| Running thing (a machine, an app, an agent's run) | Start only by a person's press; what it is doing now; its log; stop; what it cost; where its output went |
| Chart | The question it answers in its title; the unit once; the source and age of live data; hover for the value; an honest empty and loading state (`craft/data.md`) |
| Menu | About where it was opened; one page of about seven rows; contextual rows first; an action that cannot be done shown with its reason (`panels.md`) |
| Overlay | Says how to leave in words; leaves on Esc; puts the camera, the selection and the keyboard back (`panels.md`) |
| Canvas | Pan, zoom to the pointer, pick, pick several, move, undo, a way back to where you were; never takes the page's scroll (`canvas.md`) |
| Setup | An index of steps, one on screen, Back and Next in one place, errors as cards with the one next action (`panels.md`) |

## The classes of correction, and where each is caught

What the owner corrected by hand, by class, with the rule that now holds it and the critique pass
that would have caught it first.

| Class | What it looked like | Rule | Caught by |
|---|---|---|---|
| Chrome drift | a new kind of card's tray too tall, its icons another colour | rule 4; `cards.md`, Chrome in use | `critique.md` 15 |
| Placement | a pill or a bell loosely placed, "a bit floating"; tools on the wrong edge | `panels.md`, Everything is situated; `cards.md` | `critique.md` 21 |
| Chrome on call | every container's add button showing on any hover | `cards.md`, Chrome in use | `critique.md` 15 |
| Clipped | a portrait's head cut, menu items overflowing, specimens cropped | rule 6 | `critique.md` 22 |
| Layering | buttons that cannot be pressed because something lies over them; hover chrome lost across a gap | rules 2 and 6 | `critique.md` 22 |
| Selection drawn twice, too heavy or a pixel off | a thick stroke round what is picked; a rounded row pick; a ring off centre | rule 3; `tables.md` | `critique.md` 19 and 23 |
| Off the scale | a radius asked for on one thing carried to its neighbour; a scroll bar thicker than a line | rules 1 and 7 | `critique.md` 24 |
| Motion | chrome fading in; a menu animating that should already be there; motion between panes nobody asked for | rule 8; `motion/` | `critique.md` 10 and 32 |
| Menus | a menu too long, descriptions too long | `panels.md`, Menus | `critique.md` 17 |
| Night missed | white on white; neon blues at night; a step that vanishes | rule 9 | `critique.md` 12 |
| Small targets | a close button 8 px on screen at a far zoom | rule 5; `canvas.md` | `critique.md` 25 |
| Overlays | a preview that was hard to leave | `panels.md`, Anything that takes over the screen | `critique.md` 18 |
| A missing job | a table with no sort or filter; a table that cannot be resized | rule 11 | `critique.md` 20 |
| Decoration | "what is this?"; a generic default image | `panels.md`, Colour and pictures | `critique.md` 13 and 14 |
| Handling | a left press that grabs everywhere | `canvas.md`, What a press grabs | `critique.md` 9 and 26 |
| Physicality | a stack that reads as pages | `cards.md`, Stacks; `play.md` | `critique.md` 15 |
| Feedback | a press or a drop with no answer | `play.md`; `motion/` | `critique.md` 27 |
| Names that do not resolve | a font that silently falls back to its parent's | rule 10; `css-traps.md` | `critique.md` 24 |
