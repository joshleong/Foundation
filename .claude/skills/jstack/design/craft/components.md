# Components, tokens and the specimen page

Use this when something drawn repeats, drifts or has no home: the same button styled three ways,
a hard-coded colour in a component, a pattern built twice, a new control a screen needs, a value the
tokens lack, or a design document that no longer says what the code does. It covers when a thing
becomes a component, what variants it gets, how it is shown on the specimen page, how tokens are
named, and how the design system is written down. `playbooks/design.md` steps 6, 7 and 12 are the
rules this file serves (look for an existing component first, tokens only, specimen first, a fix
repeated on three surfaces becomes shared).

## When a thing becomes a component

- **Three uses with the same intent.** Extract what is used three times or more for the same job.
  Premature abstraction is worse than duplication.
- **Same look is not same intent.** Two buttons that look alike but serve different purposes (a
  primary action and a destructive one) stay separate, or become two variants with names that say
  the difference.
- **A new component needs a reason the existing one cannot hold** (`playbooks/design.md` step 6).
  Look on the specimen page first; extending a component with one variant is usually better than a
  sibling that is nearly the same.
- **Not too generic.** A component with twenty props that can be anything is no component; it hands
  every decision back to each screen.
- **Grow the system by what is reusable now,** not by what might someday be.

## Find the system first

Find the design system, the component library or the shared UI folder (`project.md`, "Design",
names them). Learn its structure: how components are organised and named, how tokens are
structured, how things are imported and exported. If there is none, do not create one on your own:
ask where it should live and how it should be shaped.

## Find what to extract

In the target area, look for:

- **Repeated components:** similar UI patterns used three times or more (buttons, cards, inputs,
  rows, chips).
- **Hard-coded values:** colours, spacing, type, radii, shadows and durations that should be tokens.
- **Inconsistent variations:** several implementations of one concept.
- **Composition patterns:** layouts or interactions that repeat (form rows, toolbar groups, empty
  states, an inspector section).
- **Type styles:** repeated combinations of size, weight and line height that should be one role.
- **Motion patterns:** repeated easing, duration or keyframe combinations.

## Plan the extraction

- **Components:** which elements become shared.
- **Tokens:** which values become tokens.
- **Variants:** which variations each component needs. Ask whether twelve variants are needed or
  whether three cover 90 % of uses.
- **Names:** component, token and prop names that match the existing patterns.
- **Migration:** how existing uses move to the shared version.

## Build the shared version

- **A clear API** with sensible defaults; variants named for their purpose (`intent="danger"`,
  `size="compact"`), not their look (`red`, `small-blue`).
- **Every state built in:** default, hover, focus, active, disabled, loading and error, and
  selected where it applies (`design/craft/states.md`). A component that ships without half its
  states pushes them into every screen.
- **Accessibility built in:** the right element or role, keyboard behaviour, focus management,
  accessible names, announced changes. A screen that uses the component gets these without trying.
- **Typed props and a usage note:** what it is for, when not to use it, one example.
- **Sized by the system:** control heights, insets and icon sizes from the scale, so it fits beside
  its neighbours without overrides.

## Tokens

- **A token has a meaning.** Not every value is a token; a token says a role (`--space-inset-card`,
  `--text-figure`, `--color-carrier`, `--dur-quick`). One-off values that serve one layout stay
  local, on the grid.
- **Primitive and semantic layers.** Primitive tokens hold values (`--grey-100`, `--space-4`);
  semantic tokens hold roles and point at primitives (`--color-carrier: var(--grey-100)`). Themes
  remap semantic tokens; components use only semantic ones.
- **Every colour token has its night value** in the same change (`design/craft/colour.md`).
- **The groups a tool needs:** colour roles; type roles (family, size, weight, line height,
  tracking, numeric features); spacing steps on the grid; radii (the corner scale: control, face,
  carrier); line widths; shadows (few); motion durations and easings; z-index layers; breakpoints
  or container widths; control heights.
- **Names describe purpose, not value.** `--radius-card`, not `--radius-12`. A rename is a migration,
  done in one change.

## Migrate

- **Find every instance** of the pattern being replaced.
- **Replace each** with the shared version.
- **Check parity:** visual (capture before and after, `playbooks/design.md` step 3) and functional.
- **Delete the old implementations** in the same change. Two ways to draw a button is how drift
  starts again.

## The specimen page

The project's specimen page (`project.md` names it) shows every component alone, in every variant
and state, in day and night. It is where a component is designed and checked before a screen uses
it.

- **Narrowest width first,** then wider.
- **Every state visible at once,** side by side, not behind interactions: hover, focus, active,
  disabled, loading, error, selected, with long text and empty content.
- **Real content,** at realistic lengths, never lorem.
- **Captured** with the project's capture command; its pictures are the component's evidence.
- **Kept current.** A component changed without its specimen updated is a finding.

## What code draws and what it does not

Decide the medium of every region before building, and check it with the person when it is costly
to get wrong: text, controls, chrome, diagrams with countable parts and anything that must move,
scale or respond is drawn in code; a figure, a photograph, a textured material, an illustration with
perspective, shading or drawing skill in it is an asset, produced as one
(`agents/design-asset-producer.md`). A painted region planned as code is the most expensive mistake
a build makes: it comes back as CSS bevels and clip-path silhouettes, which are tells
(`design/review/tells.md`). Dropping a region that needs an asset is the person's decision, never a
silent flattening.

## Writing the design system down

The project's design document records the system so later sessions stay on it. `project.md` names
the document and its format; when the project has none, use the shape below. It is written from the
built code, never from intentions (`agents/design-documenter.md` does this after a build).

**When to write it:** when a coherent look exists in code with no document; when a new look's first
build finishes; when the document has drifted from the code; before a major redesign. If the document
exists, never overwrite it silently: show the person the sections that would change and offer
refresh, overwrite or merge.

**Find the design assets, in this order:**

1. CSS custom properties (`--color-`, `--font-`, `--text-`, `--space-`, `--radius-`, `--shadow-`,
   `--ease-`, `--dur-`), with file and value;
2. a theme configuration (`tailwind.config`, a theme file, a CSS-in-JS theme);
3. token files (`tokens.json`, Style Dictionary, the W3C format);
4. the core components (buttons, inputs, cards, navigation, dialogs, rows);
5. the root stylesheet;
6. computed styles in the running app, through the session's browser tool, to catch what tokens
   miss.

**Group what was found by role:**

- **Colours** by role (primary, secondary only if there are two accents, neutrals, state, data).
- **Type:** observed sizes and weights mapped to roles, with families and the scale ratio.
- **Depth, layout, shapes and components:** shadows (or "flat, with tonal layers"), the grid,
  breakpoints, the spacing rhythm, radii, borders, and the anatomy of recurring components (shape,
  colour, padding and states). Stop at genuinely reused tokens and real components; never invent a
  token or a component that is not there.

**Sections, in this order** (leave out any that has nothing to say rather than inventing rules):

1. **Overview:** the idea of the look in two or three paragraphs, the confirmed rejections, and a
   short list of key characteristics.
2. **Colours:** one sentence of character, then each colour with a descriptive name, its value and
   where it is used.
3. **Typography:** the families and their character, then each role with weight, size, line height,
   tracking or measure, and its purpose.
4. **Layout:** the grid, container behaviour, density, breakpoints and the spacing rhythm, with
   observed values only.
5. **Elevation and depth:** shadows with their values and uses, or tonal layering, or "no shadows".
6. **Shapes:** the corner strategy, borders, clipping and recurring forms.
7. **Components:** each one with a line of character, then shape, colour roles, padding, and hover,
   focus, active, error and disabled states.
8. **Do and do not:** grounded in the system or in the person's confirmed choices, never in one
   task's local rule, each line starting **Do** or **Do not** with the exact value.

**Style:**

- Descriptive language first, the exact value in brackets: "gently rounded corners (8 px)", not a
  class name.
- **Named rules** (`**The one-accent rule.**`) for the lasting doctrines, one to three a section;
  firm language for real invariants, softer for provisional choices; a one-sentence test a reviewer
  can apply where the evidence is solid.
- A rule the owner gave in review is recorded as `project.md` says: dated, his words quoted, with the
  numbers that were built.
- Never repeat token values in prose that the token list already fixes; never contradict them.
- Never record a defect as a rule: an element `design/craft/craft-floor.md` refuses is listed as a
  defect the build carries, not as house style.

## Avoid

- extracting one-off, context-bound implementations without generalising them;
- components so generic they are useless;
- extracting against the system's existing conventions;
- skipping types or prop documentation;
- a token for every value (tokens carry meaning);
- extracting things that differ in intent.

## Verify

- Every use of the pattern now uses the shared version, and the old ones are deleted.
- The component shows every state and variant on the specimen page, in both themes, at the
  narrowest width.
- No colour, size, radius, duration or easing in the change is outside the tokens.
- The design document says what the code now does.

Source: adapted from impeccable reference/extract.md, reference/document.md and reference/component-review.md, Apache-2.0; changed for jstack.
