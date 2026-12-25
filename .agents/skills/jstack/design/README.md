# The design skill

Use this folder for anything a person sees or handles: a card, a table, a panel, a menu, a canvas,
a wire, a chart, a motion, a gesture. The run is `playbooks/design.md`; this file says which
chapter to read for which job. Read `design/taste.md` and `design/craft/craft-floor.md` before any
edit to a visible surface, then the chapter for the kind of surface and the craft files for the
subject at hand. `project.md` and `project/design.md`, where the repository has one, give the
tokens, the specimen page, the capture command, the themes and the widths, and they outrank
everything here.

Five parts, each answering a different question.

## Taste: what do we want it to be?

The owner's preferences, by kind of surface. They came from his reviews, dated and quoted.

| File | Read it when |
|---|---|
| `taste.md` | Before drawing or judging anything. Every other chapter assumes it. |
| `language.md` | A design language is being set up, extended or audited, a token is missing, or a person has just corrected something by hand. Twelve rules that make a language hold without hand correction, each with what enforces it. |
| `cards.md` | Drawing or changing a card: anything that stands for one object you could pick up. |
| `tables.md` | Drawing a table, a sheet or anything made of cells, and before drawing how anything is picked. |
| `sections.md` | Drawing or changing a container on a canvas that holds cards. |
| `panels.md` | Drawing a screen people build in: panels, inspectors, side lists, menus, setups, overlays, loading. |
| `canvas.md` | Building anything a person pans and zooms: what a press grabs, the wheel, what keeps its size under zoom, the camera. |
| `flow.md` | Drawing ports, wires, tags on wires, and what travels along them. |
| `floor.md` | Building an isometric view of a flow, a facility or a twin. |
| `guides.md` | Drawing a line that shows only while a hand adjusts something. |
| `play.md` | Giving something weight, a place to go, or a delight. |
| `atmosphere.md` | A hero, an empty state, a chart, agents working together, a pill or a prompt has to feel alive: living grain fields, line diagrams, playful pills, fewer boxes. |
| `css-traps.md` | A look does not change after an edit, or before writing rings, shadows, layers or motion. |

## Craft: how is it made well?

One subject a file, in `craft/`.

| File | Read it when |
|---|---|
| `craft/craft-floor.md` | Right before any edit to a visible surface. The minimum every surface meets, and the refusals. |
| `craft/shape.md` | Before drawing anything new or replacing a layout: what the surface is for, how much to invent, the questions to ask, the brief. |
| `craft/layout.md` | A surface reads in the wrong order, groups wrongly, is cramped or does not line up: regions, toolbars, inspectors, tables, canvases, dialogs. |
| `craft/type.md` | Labels and values weigh the same, sizes drift, figures jump as they update, names get clipped, or text runs too wide. |
| `craft/colour.md` | A hue has no job, a state is told by colour alone, contrast fails, or night is day inverted. |
| `craft/states.md` | Before calling anything finished, or when real data breaks it: empty, loading, error, offline, long text, many items, permissions, undo, destructive actions. |
| `craft/words.md` | A label, error, empty state, tooltip or unit makes the person guess. |
| `craft/less-and-more.md` | The intensity is wrong: distil, quieter, a scoped bolder pass, delight, and how far to push in an app used all day. |
| `craft/first-use.md` | The first run, empty states, a feature nobody finds, shortcuts, teaching in place. |
| `craft/adapt.md` | Other window sizes, split panes, zoom levels, touch and pen, high-density screens, desktop shells, tablets and phones. |
| `craft/data.md` | A figure, a row of key figures, a chart or a live readout. |
| `craft/components.md` | Something repeats or drifts, the tokens lack a value, the specimen page needs updating, or the design document must be written. |
| `craft/performance.md` | Something feels slow, or before shipping heavy rendering. Measured before and after. |

## Motion: does it move, and how?

`motion/README.md` is the index and holds the short rules. The files most often needed:

| File | Read it when |
|---|---|
| `motion/principles.md` | Deciding whether anything moves at all, why, and how it should feel; reduced motion. |
| `motion/animate.md`, `motion/recipes.md` | Building one animation; the common cases (press, popover, dialog, panel, toast, table row, card drag, a wire being drawn). |
| `motion/choreograph.md`, `motion/choreograph-recipes.md` | Several things move on one event. |
| `motion/gestures.md` | Anything held: drag, throw, swipe, resize, a wire, pan and zoom. |
| `motion/interrupt.md` | Motion jumps, restarts or blocks when triggered again. |
| `motion/performance.md` | Dropped frames; which property to animate; desktop shells, canvas and WebGL. |
| `motion/layout-shift.md`, `motion/layout-shift-catalog.md` | Content moves when nobody moved it. |
| `motion/standards.md`, `motion/vocabulary.md` | The exact value to cite; the exact name of a motion. |
| `motion/review.md` | Reviewing motion code or captured frames. |
| `motion/improve.md`, `motion/audit.md`, `motion/plan-template.md` | Auditing a codebase's motion and writing plans for workers. |
| `motion/opportunities.md`, `motion/remove.md` | Finding where motion belongs; cutting motion from an over-animated app. |
| `motion/break.md`, `motion/break-catalog.md` | Stress-testing a component with worst-case data and rough use. |

## Design engineering: does it feel right?

| File | Read it when |
|---|---|
| `engineering/design-engineering.md` | The details of feel: press and hover, popovers, tooltips, hit areas, focus, nested radii, optical alignment, numerals, selection, scroll, forms, keyboard. |
| `engineering/apple.md` | A fluid, physical feel; materials and depth; restraint. |
| `engineering/prototype.md` | Choosing between several working variants by feel. |
| `engineering/libraries.md` | A task may need a library. |
| `engineering/learning-taste.md` | Turning a session's corrections into written rules. |

## Review: is it good, and how do we know?

| File | Read it when |
|---|---|
| `critique.md` | Judging pictures of the real surface. The passes, numbered, each catching one class of fault. |
| `review/rubric.md` | Scoring: cognitive load, the ten heuristics, personas, and how they feed the seven design scores. |
| `review/critique.md` | A full scored review with two independent assessments and a saved record. |
| `review/audit.md` | The measurable checks: accessibility, keyboard and focus, contrast, hit targets, reduced motion, performance, theming. |
| `review/tells.md` | The signs a surface was made carelessly or on a model's defaults, each with its replacement. |
| `review/polish.md` | The last pass before showing a person. |

Second eyes, started as `agents/README.md` says: `agents/design-finish-reviewer.md`,
`agents/design-motion-reviewer.md`, `agents/design-documenter.md`,
`agents/design-asset-producer.md`.

## The order that removes hand correction

Most corrections a person has had to make by hand were visible in a picture nobody took. The
playbook's loop is: decide in writing, build on tokens, picture every state in every theme, look
at each state at 2×, do the whole job on the surface with pointer and keyboard, run the passes,
fix in rank order, picture it again. When the person still corrects something, the rule is pulled
out the same day with the token, test or pass that will hold it (`language.md`, rule 12).
