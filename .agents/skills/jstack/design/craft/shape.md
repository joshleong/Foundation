# Shape: deciding what a surface is before drawing it

Use this before anything new is drawn: a new screen, panel, inspector, flow or canvas mode, a
replacement look for one, or a change big enough that the old layout is in question. Shape asks,
decides and writes a short brief. It writes no code. It feeds steps 1 to 5 of `playbooks/design.md`
(fence the surface, read the taste, picture it, score it, write the decisions); a small refinement
inside a settled surface skips it and starts at that playbook's step 1.

## Two rules that come first

- **The brief wins.** A look, a material, a palette or a type the person pinned is kept, even where
  it meets a tell in `design/review/tells.md` or a refusal in `design/craft/craft-floor.md` (a ban
  is still a ban). Steering a clear brief toward your own taste is a failure, not a contribution.
- **Refinement preserves; redesign replaces.** A refinement keeps the surface's look, behaviour,
  words and everything outside the scope. Ask before replacing factual text or adding a claim. A
  redesign keeps what the product is and does (its content, its functions, the platform's own
  controls, its constraints) and treats the old look as evidence of the subject and as an
  anti-reference, not as authority. Never split the difference by polishing a look that is being
  discarded. A project with no design document is not therefore greenfield: a coherent look in the
  code is an established look.

## The mode of the surface

Choose the mode from the surface, not from the product, and write it in the brief.

- **Operate** (the default for jstack): the person came to get a job done. Tools, panels, tables,
  editors, inspectors, dashboards, settings, canvases with work on them. Scanning, consistency and
  the real scene of use lead.
- **Read**: the person came to understand something. In-app help, a changelog, a long description,
  a report. Structure for comprehension first (see "Read surfaces inside a tool" below).
- **Experience**: the object is the surface. A 3D viewport, a twin, a film player, a gallery of the
  person's own work. The object leads and the chrome recedes; `design/taste.md` ("the object
  leads") is this mode's rule.

A fourth mode, persuasion (landing pages, marketing, pricing), is not jstack's work and is not
covered here. A tool's welcome screen is still Operate: it gets the person to work.

## 1. Decide what is already true

Read the project's design document, the tokens, the specimen page, representative components and
the surface's neighbours (`project.md`, "Design", names them).

- **Redesign:** keep the product's truth, content, functions and constraints; replace the old look
  rather than polish it.
- **Established look:** inherit it. A missing design document never erases a coherent look in the
  code; record that look (`agents/design-documenter.md`) instead of inventing one.
- **Incomplete look:** keep the confirmed tokens and the traits a person would recognise, then
  extend the system with the person for this surface.
- **No look at all:** create one with the person. This is rare in jstack; every product it serves
  already has tokens.

A section, component, feature or state inside an established surface inherits that surface. A
local addition is never an identity exercise.

## 2. Choose the amount of invention

- **Extend an existing surface.** Inherit its look and its composition. Decide only the new
  purpose, content, hierarchy, states and interaction, and how the addition joins what surrounds
  it. No structure round, and no change to the design document unless the person approves a lasting
  system change.
- **A whole new surface inside an established look.** Keep the visual system fixed. Derive five to
  seven materially different structures from the content, the task and how people behave on it,
  ordered by how well each fits. A new screen, panel or flow is open unless the person's own words
  fix its layout; the kind of content (a table, a list of dates, a form) never settles it by
  itself. Show three of them to the person as sketches of the first view: real markup on the
  project's own tokens, captured with the project's capture command, presented side by side with
  equal care. Each must differ from the others at thumbnail size. A variant only its description
  can tell apart adds no choice. The picked sketch sets the composition.
- **A new or replacement look.** Only on the person's word. The look lends four things to a
  working screen and only these: type, palette, density and one signature move (see "Operate"
  below). Write the decision into the project's design document before the build.

A narrow, specified request (one control, one state, one panel the person described) skips the
structure round.

## 3. Ask what will change the work

No code and no visual direction yet. When the app cannot run, look at committed screenshot
fixtures or visual-regression baselines against the current tokens and code before planning.

**Cadence.**

- Use the question tool `harness.md` names when it exists; otherwise ask in the reply and stop.
- Ask two or three related questions a round, then wait. One round is the default; a second only
  when the answers expose a material gap.
- Do not send a questionnaire, repeat settled facts, or turn obvious facts into menus. State the
  likely reading and invite correction.
- A sparse request needs at least one round of answers. A precise one may need only a short
  confirmation.
- A jstack worker cannot ask the person. It writes its assumptions into the brief, marks them, and
  returns; the lead asks.

**Round 1: purpose, people and outcome.** Choose the two or three questions that most change the
result:

- What is this surface or feature for, and what problem must it solve?
- Who reaches it, in what situation and state of mind? (Mid-task with both hands busy, reviewing at
  the end of a day, setting up once a year.)
- What is the one thing they must understand or do here? What does success look like?
- What is true here that a neighbouring product or a template could not claim? (The object it
  shows, the number only this product computes.)

**Round 2: material, behaviour and boundaries.** Only for decisions still open:

- What real content, data and assets must it carry? What are the realistic minimum, typical and
  maximum (rows, characters in a name, items in a list, digits in a figure)?
- Which states and transitions matter: first run, empty, loading, working, error, success,
  offline, unknown, no permission, overflow, expert use?
- What fidelity and breadth: an exploration, one production-ready screen, a full flow, a wider
  surface?
- What must stay untouched? What would make the result feel wrong even if it looked finished?
- Which platform, framework, performance, accessibility, localisation or delivery constraints bind?

Never ask for CSS values or for a choice between canned aesthetic lanes. On a new look these are
product questions only: propose no look of your own in a question, because a direction named in a
question is the direction the answer confirms.

## 4. Operate: what a working screen owes the person

Someone who uses tools like this one should know where everything is before they notice the look.
The bar is earned familiarity: the tool disappears into the task.

**The product test.** Can a person fluent in this category trust the interface at once, or do they
pause at every slightly-off component? A working screen fails less often by being flat than by
being strange without purpose: decorated buttons, mismatched form controls, motion for its own
sake, display faces where labels belong, invented affordances for standard tasks.

**What the look lends.** Type, palette, density and one signature move, and nothing else. It never
supplies the layout, the navigation model or the controls. Colour does real jobs: a committed tone
for the shell (a carrier, a rail, a tinted ground), the state colours, data series, selection and
the signature move. A grey screen with one accent is the category default without the category's
polish, not restraint. A look borrowed from a tool the audience operates (a terminal, a scope, a
control panel, a cockpit) or from a film's interface comes back as a costume on a working screen:
take only what transfers as type, palette, density and one move.

**Shell first.** Describe the first view as the product's shell: the navigation, the work areas and
what each is for, the data the person reads first and its states, and only then where the
signature move lives. Name the move concretely, so the build can find it: "a run's health drawn as
a lane of carriers", "a schedule set in a timetable's column rhythm". A direction whose look shows
only as a colour scheme has not found its move.

**Structures vary organisation, never the look.** The three sketches differ in the navigation model
(side rail, top bar, command first), how the work areas divide the window, which data leads, the
density, and where the signature move sits. A variant that adds texture or ornament goes the wrong
way: on a working screen, more look is a costume.

**Real content in every sketch.** The product's name, realistic data with plausible values and
units, real labels, and one state worth seeing (an alert, a degraded run, an empty filter
result), never placeholder tiles. State colours sit on top of the palette only where they carry
meaning. A headline figure that moves over time shows its recent history, with the onset marked
where something changed.

**Self-check each sketch.** With the name covered, does it read as a product of its category?
Could the person do the task from it? Is it at least as clean as the best product in the
category (an aligned grid, consistent spacing, a real type scale, clear hierarchy) and more
distinctive? The signature move adds to a screen that is already that clean; it never stands in for
it.

### Operate in depth

Typography (`design/craft/type.md` has the whole of it):

- One family is often right. A working screen needs no display and body pairing.
- A fixed scale, not a fluid one. People view at a steady density; a fluid title that shrinks in a
  sidebar looks worse.
- A tight ratio between steps, 1.125 to 1.2. There are more type roles here than on a page, and
  exaggerated contrast is noise.
- Prose still keeps a measure of 65 to 75 characters. Data and compact UI run denser; a table at
  120 characters and more is fine.

Colour (`design/craft/colour.md`):

- Restrained is the floor. A single surface can earn more (a report whose one category colour
  carries it, a first-run screen), but restraint is the default.
- A standard state vocabulary: hover, focus, active, disabled, selected, loading, error, warning,
  success, info.
- The accent is for the primary action, the current selection and state, never decoration.
- A second neutral for sidebars, toolbars and panels, a step cooler or warmer than the work
  surface (the carrier in `design/taste.md`).

Layout: responsive behaviour is structural (collapse a sidebar, reflow a table, change the columns
at a width), not fluid type.

Components (`design/craft/components.md`, `design/craft/states.md`):

- Every interactive component has default, hover, focus, active, disabled, loading and error. Do
  not ship half of them.
- Skeletons for loading content, not a spinner in the middle of it.
- Empty states that teach the interface, not "nothing here".
- One affordance vocabulary across the surface: the same button shape, the same form controls, the
  same icon style.
- Overlays escape their container. A dropdown positioned inside an ancestor that clips or scrolls
  gets cut off; use a top layer (a dialog, the popover API, a fixed position or a portal).

Motion (`design/motion/` holds the whole of it):

- 150 to 250 ms for most transitions. People are in flow; do not make them wait.
- Motion carries state, never decoration: a change, feedback, loading, a reveal, nothing else.
- No orchestrated load sequence. A tool loads into a task; nobody wants to watch it arrive.

What a working screen does not do:

- Decorative motion that carries no state.
- Inconsistent components across screens. If "Save" looks different in two places, one is wrong.
- Display faces in labels, buttons or data.
- Standard affordances reinvented for flavour (custom scrollbars, strange form controls,
  non-standard dialogs).
- Heavy colour or full-saturation accents on inactive states.
- A modal as the first thought. Exhaust inline and progressive options first.

What a working screen may do that a page may not:

- System fonts and familiar sans faces.
- Standard navigation: a top bar and a side rail, breadcrumbs, tabs, a command palette.
- Density: tables with many rows, panels with many labels, dense information where people need it.
- Consistency over surprise. The same vocabulary screen to screen is a virtue; delight is kept for
  moments, not pages (`design/craft/less-and-more.md`).

### Read surfaces inside a tool

The person's question leads; wayfinding stays intact at every step. Help reads as help, a changelog
as a changelog. The product's look owns the frame (the panel head, the rail, how code, tables and
notes are set); the reading column inside it stays calm: a reading size near the body role, real
contrast, a measure of 60 to 75 characters, nothing moving behind the text. Monospace is for code,
parameters and identifiers, never the running text or the headings by default. The look never
supplies the reading order and never replaces the navigation with something the person must learn.
Self-check: can a reader tell where they are and where to go next, and read the body comfortably?

## 5. Write the brief

The smallest useful brief:

1. **Job and person:** who arrives, their context, their need, and the mode.
2. **Outcome and proof:** the primary task or action, what success is, the real data, and what is
   true only of this product.
3. **Chosen direction:** the structure (which sketch), the interaction idea, the order things are
   read in, the focal element, and what that means for the build.
4. **Scope and boundaries:** fidelity, breadth, interactivity, the named target, what stays
   untouched, and the anti-goals.
5. **States and ranges:** realistic data ranges and every state that matters.
6. **Interaction and layout:** hierarchy, regions, how it behaves at each width, affordances,
   feedback and transitions, as intent, not CSS.
7. **Constraints and open decisions:** platform, delivery, accessibility, localisation, components
   to reuse, and the choices a builder must not invent.

Three to five bullets when the task is settled; the full structure only for an ambiguous,
multi-screen or stand-alone plan. Do not restate the conversation. Present the brief for the
person's confirmation or one round of correction, then stop: shape never writes code. With no
person to ask, mark the assumptions plainly, return the brief, and stop.

## 6. Record the decision before the build

After confirmation, the build starts from `playbooks/design.md` step 5, the decisions table
(anatomy, grid, type roles, what colour means, what moves and why, the one element only this object
has). Shape adds four lines above that table, about 150 words in all:

- **Thesis:** the one idea this surface owns, and the category default it refuses.
- **Story:** what the person understands, believes and does here, in order.
- **First view:** the exact composition, scale and where the primary action sits.
- **Form:** the chosen structure and why it beat the other two.

If any line reads like a mood ("clean", "modern", "calm"), the direction is not decided. A
decision that changes the look or layout goes into the project's design document before the build
(the playbook says so); a direction for one surface stays in the evidence folder with the
pictures.

Never copy the brief or these lines into shipped code: no comments, hidden elements, data
attributes, serialized props, bundle strings, metadata or accessibility-only text that carries
them.

## 7. Build with full commitment

Build the chosen direction, not a safer reading of it. The structure supplies the reading order and
the component conventions; the product supplies every fact. Land the first build fully committed;
the passes after it make the committed thing clear and usable, never dilute it. In unattended work
the safe rendition is the known risk.

- **The first view is a thesis, not a header.** It shows the mechanism at once, at the scale the
  object has in use; do not trap the object inside a generic card or a banner. The memory test: if
  someone closed the window after one look, what would they describe an hour later? If the honest
  answer is a mood, the surface has not committed.
- **Prove, do not claim.** Show the product doing its job: the run moving, the part fitting, the
  number this product alone computes. Demonstration data is design material: author it at full
  fidelity and label it synthetic. Claims are never invented.
- **Author the content, never chrome in its place.** Good surfaces live on carefully made content:
  names, entries, thumbnails, sample scenes. A gradient, glass, a generic icon tile or a decorative
  shape where an authored asset belongs is the gap wearing chrome. An asset the code cannot draw
  goes to `agents/design-asset-producer.md`.
- **Build the technique the direction names.** When it names a canvas, WebGL, a shared-element
  transition or a live preview, build the technique, not a still imitation of it.
- **One rhythm.** One spacing scale throughout, with more space above a heading than below it; a
  dense region earns a quiet one beside it.
- **Keep what works.** Semantics, accessibility, performance, responsiveness, the project's
  conventions and the behaviour that already worked.

## 8. Look, then hand it to a reviewer

**Capture.** Use the capture command `project.md` names, at every width and in every theme it
lists, into the evidence folder. Drive every reachable state in one pass (open, closed, hover,
focus, error, empty, overlong content) and look for overlap and clipping. Before sending captures
anywhere: let entrance motion settle, capture from the top, and open every image once to confirm
nothing is blank, wrong or half-loaded. An invalid capture is taken again, not reviewed.

**Self-check.** Walk the four lines of step 6 over the captures: every action in the story works,
drawn objects read at their shipped size, and the first view says what this is and what to do
within seconds. Fix the material gaps in one batch and look once more.

**Finish review.** Then stop hunting defects in the build thread. Start a fresh jstack worker as
`agents/design-finish-reviewer.md` with the packet that file names. Act on its first word:

- **recapture:** the evidence failed. Capture again cleanly and send it for a fresh full review,
  never a verdict pass.
- **rebuild:** the build failed the direction wholesale. Re-derive the named regions and assets at
  once and send new captures for a fresh full review. Tell the person; consult them on a second
  rebuild, or when approved content would be discarded.
- **fix:** apply the material fixes in one batch, strictly from the findings, capture the same
  files again, and send them to the same reviewer for a verdict pass. An unattended run gets one
  correction round; an attended run may take a second if fixes stayed partial, then the person
  chooses between shipping and another round. Stop when a round resolves nothing.
- **ship:** report the verdict at its scope and go on to the record.

Report the reviewer's word as it gave it, with its scope, without softening open findings. A
verdict pass is not whole-surface approval. When the person challenges a "ship" with evidence, put
it in a fresh packet for a fresh reviewer.

**Record.** When the look or a system rule changed, start `agents/design-documenter.md` to bring
the project's design document in line with what was built. If that document has a section the
change would rewrite, show it to the person first and ask whether to refresh, overwrite or merge.
Then `playbooks/design.md` step 12.

Source: adapted from impeccable reference/shape.md, reference/craft.md, reference/new-work.md, reference/mode-operate.md, reference/operate.md and reference/mode-read.md, Apache-2.0; changed for jstack.
