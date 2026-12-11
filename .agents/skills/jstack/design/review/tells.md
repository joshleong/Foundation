# Tells: signs an interface was made without care

Use this when looking at a surface to find what gives it away as made on defaults: by a model left
to average every interface it has seen, or by a person in a hurry. Each tell has its replacement.
Remove a tell on sight, unless the person's brief or the project's design document asked for it
(the brief wins, except over a ban). The owner's own table of tells is in `design/taste.md`; it is
repeated here with the rest, and where the two ever disagree, `design/taste.md` wins. The craft floor
(`design/craft/craft-floor.md`) holds the minimum checks; this file is the long list a critique and a
finish review hold the captures against. In a critique, a tell is ranked **loud**.

## How the generated look clusters

Generated interfaces fall into a few looks whatever the subject:

- a warm cream ground, a high-contrast serif display face and a terracotta or signal-red accent;
- near-black with one neon accent and glowing edges;
- broadsheet hairlines, an italic display serif and small tracked mono labels;
- flat saturated ink with black boxes, hard offset shadows and heavy condensed type;
- and for tools: a grey sidebar, a white main area, one blue or violet accent, rounded cards with a
  hairline and a wide soft shadow, an icon in a tinted tile on every row, and four key-figure tiles
  across the top.

Each is legitimate when a brief asks for it. Where the brief leaves the look free, landing in one of
them means the self-check failed: if someone could guess the look from the category alone, rework it.
Negative constraints in a brief (no gamification, no hype) rule out those devices, not energy; and a
pinned look is pinned, not its softest rendition.

## Structure

| Tell | Instead |
|---|---|
| A card around every group | Nearness and a hairline; a box only where the thing is an object you pick up (`design/panels.md`) |
| Cards inside cards | Flatten: spacing, type and dividers |
| Three equal columns of anything; a grid of same-size cards of icon, heading and text as the structure of a screen | A structure derived from the content and the task; equal only where the items truly are |
| Four key-figure tiles across the top: big number, small label, accent | The figures this person acts on, sized by importance, grouped by subject (`design/craft/data.md`) |
| A kicker or eyebrow above a heading (a tiny tracked or capitalised label as its own block) | Delete it; the heading carries itself. A group caption over rows with no heading under it is a section label, not a kicker |
| A label above a heading that says what the heading says; a heading over two lines | One heading, short (`design/critique.md`, "Ours, and real") |
| Small section numbers (01, 02, 03) beside headings | Hierarchy and order carry the sequence; numbers only for real steps |
| A modal as the first thought | Inline, a popover, a drawer, a step in place; a modal only for interruption or protected focus |
| A status pill for a thing with one state | No pill; state shown only when it can differ |
| The same text three times in one card or panel (a label wired into every slot) | Say it once, in the slot where it matters |
| Every option a bordered card or a cloud of pills of different widths | Rows, or one segmented control; many options, a list with a filter (`design/panels.md`) |
| A drawer or panel floating over the work with a shadow, unanchored | A column of the frame with a hairline; situated, flush (`design/panels.md`) |
| A stack of identical cards that reads as a pager (a counter and arrows) | Something a hand can lift off; the real thing shown |
| A column of content running far past the fold beside a short one | Balance the columns, cap the tall one |
| Cards flush against a scroller's edge on one side, with a gutter on the other | Equal inset on both sides |

## Edges, depth and selection

| Tell | Instead |
|---|---|
| A thick dark outline for selected, running or done | A tone step on the carrier, a 1 px ring at most, and a mark in the head (`design/taste.md`) |
| A coloured stripe down a card's edge (a one-sided border, an inset shadow, a pseudo-element), on a rounded box | The state's mark and word in the head; a full hairline, a tint, or a leading icon |
| A thick accent border on a rounded card | No border, or no radius; never the clash |
| Shadows stacked for depth | One tone step and a hairline; one soft shadow on what is lifted |
| A hairline border with a wide soft shadow on every card of a row | One or the other: a defined edge or soft elevation, chosen once |
| Hard offset shadows (`4px 4px 0`) outside a look built on them | A tone step or a real shadow |
| Glows: a zero-offset coloured halo, a coloured blurred shadow on a dark ground | Neutral elevation; light only where it means something |
| A radial-gradient halo or spotlight behind content | A solid or slightly shifted ground |
| Gradients, glows and glass on work surfaces | Solid tokens; glass only for the job the project names |
| Faked material: CSS bevels, embossing, stamped metal, chalk | Physicality as behaviour (weight, a landing, a place things go), not gloss (`design/taste.md`) |
| Everything a pill | The corner scale: control, card face, carrier |
| A selection ring drawn by each cell inside itself, a pixel off its grid lines; a rounded ring on square cells; a second outline beside the ring | One ring, drawn once, on the lines, in the shape of the thing (`design/tables.md`) |
| A thick, ringed bar for a line being dragged; a guide that stops at a card or hides behind one | One hairline, whole, dashed and lighter where it crosses a surface (`design/guides.md`) |
| A line made bolder with `scale()` | A width: a scaled line grows past its ends |
| Dots stuck on a card's edge as ports | Bays: the card's own form extended (`design/flow.md`) |
| Every wire the same line | Kind is colour, route is dash, condition is a tag on the line (`design/flow.md`) |

## Colour

| Tell | Instead |
|---|---|
| Purple or violet gradients; cyan on dark; neon ink on near-black | A palette chosen from the product's meaning |
| A warm cream or beige ground by reflex | A ground chosen from the scene of use and the palette |
| Gradient text on headings and figures | Solid colour; weight or size for emphasis |
| Grey text on a coloured ground | A darker shade of that colour, or near-white |
| A hue with no meaning; a state colour used for decoration | Every colour names a role (`design/craft/colour.md`) |
| Full-saturation fills on idle chips, inactive tabs, every row's status | A small mark only where the state needs attention |
| State told by colour alone | A word, an icon, a shape or a position as well |
| A grey screen with one accent, called restraint | Colour doing real jobs: carrier, state, data, selection |
| A night theme that is the day theme inverted | Each theme composed; tone steps checked at night |
| Browser-default selection highlight and focus ring on a tuned palette | Themed from the tokens |
| Light or dark picked by category | Picked by who uses it, where, under what light |

## Type

| Tell | Instead |
|---|---|
| Labels and values in one size and weight | Value dark and large, label small and muted, unit beside (`design/taste.md`) |
| A flat scale: neighbouring roles less than 1.125 apart everywhere | At least one clear step; the figure role well above the label |
| Display faces, italic display serifs or condensed display in labels, buttons and data | The UI family |
| The same handful of faces every generated interface uses, picked without a reason | A face chosen for the product, or the system stack |
| Monospace as a "technical" costume on labels and headings | Mono for code, identifiers and measurement only |
| Tiny functional text (under 11 px) | 11 px floor; 12 to 13 for most UI text |
| Wide tracking on body text; long passages in capitals | Normal tracking; capitals for short labels only |
| Tracking crushed past legibility on titles | Optical tightening, never past -0.02 em on UI sizes |
| A paragraph across a wide panel | A 45 to 75 character measure |
| Line height under 1.3 on running text | 1.4 to 1.5 in panels |
| Justified text in a narrow column | Left (start) aligned |
| A lone word on the last line; an unbalanced two-line title | `text-wrap: pretty` and `balance`, or edit the words |
| Proportional figures in a changing number or a table column | Tabular figures |
| A name clipped mid-glyph by a neighbour | Designed truncation with the full text available (`design/craft/type.md`) |
| A heading crowded against the block above it | More space above a heading than below |
| Centred text in a tool panel | Start-aligned |

## Icons and pictures

| Tell | Instead |
|---|---|
| An icon before every label | An icon where it helps recognition, matched by a word |
| An icon in a tinted circle or rounded tile on every row or above every heading | The icon alone, in ink or muted, at text size |
| Emoji or Unicode glyphs as icons | One real family, one stroke, sized to its text |
| Icons from mixed families and weights | One family (`design/taste.md`) |
| A generic default image, a stock illustration, a decorative banner ("what is this?") | The person's own work, a live preview, an honest empty frame in the true shape (`design/panels.md`) |
| A pictorial scene assembled from primitive SVG shapes | A real drawing or picture, or none |
| A many-vertex clip-path or a circle mask standing in for a silhouette or torn edge | A real alpha matte or a cut-out asset |
| A raster under a near-opaque wash, or at near-zero opacity | Let the material show, or remove it |
| Decorative grid-line or stripe backgrounds | A plain surface, or a grid only where things are placed on it |
| Sketchy "hand-drawn" SVG, noise grain filters | Crisp geometry, or a real illustration |
| A broken or empty image box | A real image, or no element |
| A portrait cropped by a circle through the head | The figure whole inside its frame (`design/panels.md`) |
| Loaded symbols as ornament | Neutral forms (a **ban**) |

## Motion

| Tell | Instead |
|---|---|
| Motion at rest: pulsing dots, shimmer, a breathing glow | Motion only when work moves or a hand acts; a pulse only on truly live data |
| The same fade-and-rise on every region at load | No load sequence in a tool; one authored moment where earned |
| Bounce or elastic easing on chrome | A natural ease-out; springs for held things (`design/play.md`) |
| An auto-scrolling marquee | Static content the person moves |
| A blinking cursor where no input exists | A real field, or nothing |
| A cross-fade through other content when a panel opens | A slide of its own region; one leaves before another arrives (`design/panels.md`) |
| Hover that moves the element out from under the pointer, or moves a neighbour | A child carries the motion; the target stays still |
| Long transitions on frequent actions | 150 to 250 ms; instant for what repeats all day |
| Content invisible until a script reveals it | Visible by default; motion adds the entrance |

Motion's full rules are in `design/motion/`.

## Words

| Tell | Instead |
|---|---|
| Marketing words in a tool: streamline, empower, supercharge, world-class, next-generation, cutting-edge | A specific verb and noun for what it does |
| Staged cadence: "Not a feature. A platform."; a short rebuttal closing every section | Plain statements |
| Dismissing something as "theatre" | Say what it does or does not do |
| Em dashes everywhere in body text | Commas, colons, full stops, brackets (`writing.md` bans them in our own prose) |
| A caption that restates its control | Helper text that answers a real question, or none |
| "Something went wrong" | What failed, why, and how to recover (`design/craft/words.md`) |
| "Nothing here" | What will be here, why, and the action that starts it |
| Buttons that say "OK", "Yes", "Submit" | The verb and its object |
| Units on every row, or on none | The unit beside a figure; once in a column's header |
| One thing called by two names | One term, kept |
| A title printed twice on one screen | Once |

## Data and truth

| Tell | Instead |
|---|---|
| Invented numbers and lorem; placeholder numbers that look measured | The object's real data, labelled synthetic data, or an honest empty state |
| A sparkline or progress ring with no readable scale, standing in for content | A trend with its period and scale, or nothing |
| A chart drawn for the screenshot with no data behind it | Remove it |
| A zero or a dash where the value is unknown | "Unknown" in words |
| False precision ("12.50000 kN") | The precision the measurement supports |
| A figure with no age, a stale figure shown as live | Its time, and stale marked stale |
| Claims the product cannot back | Claims from supplied truth only |

## Controls and behaviour

| Tell | Instead |
|---|---|
| A raw range input, a native select, a `title` tooltip in a product with its own controls | The product's own control (`design/critique.md`, "Ours, and real") |
| Standard affordances reinvented for flavour: custom scrollbars, strange form controls, non-standard dialogs | The standard, in the product's look |
| A control that looks pressable and does nothing; a dead link | Working, or removed, or disabled with the reason |
| Half the states: no hover, no focus ring, no disabled, no error | All of them (`design/craft/states.md`) |
| An action missing with no word on why, where a person would look | Shown disabled, with the reason |
| A menu taller than a page, or scrolling inside itself | One page and an index (`design/panels.md`) |
| An overlay with no way out but a lone close mark far from the eye | Words on how to leave, Esc, and the person put back where they were |
| A dropdown clipped by its scrolling container | A top-layer popover |
| A control floating over the work that does not take the press | Checked for what is on top at its middle, in every state |
| Two lists of the same things side by side | One list; the other folds |

## How it was made

These are not visible in one element; they show in the whole.

- **Never looked at.** A surface reported done with no captures, or captured only in one state, one
  width or one theme. A design that was never looked at is reported as not looked at.
- **The first rendition shipped.** No round of look and fix; the first thing that compiled.
- **Restraint that removes the product.** Quiet chrome and no object: the kit without the thing. The
  last row of `design/taste.md`'s table, and the one that matters most.
- **Polish on a discarded look.** A redesign that split the difference with the old look.
- **A local addition turned into a new identity.** New colours, faces or radii for one panel.
- **Drift by three.** The same fix made separately on three surfaces instead of once in a component or
  a token.
- **Taste over the brief.** A pinned look steered toward the builder's own preference.
- **Could be any product.** Cover the name: if it could be anyone's screen, the object is missing
  (`design/critique.md`).

Source: merged from jstack 1.0 design/taste.md and playbooks/design.md, and adapted from impeccable skill/SKILL.src.md, reference/craft-floor.md, reference/new-work.md, reference/operate.md and the descriptions in its detector registry, Apache-2.0; changed for jstack.
