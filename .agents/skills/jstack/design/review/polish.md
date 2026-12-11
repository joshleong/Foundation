# Polish: the last pass before showing a person

Use this as the final pass on a surface before a person sees it: after a build, after the craft files
have done their work, after a critique's fixes. Every craft file in `design/craft/` ends by handing
off here. Polish is refinement, never a redesign in disguise. It keeps the established look, the
content, the behaviour and everything outside the scope. If the idea itself is wrong, say so and
recommend a redesign (`design/craft/shape.md`) or a bolder pass (`design/craft/less-and-more.md`)
instead of slipping a replacement in. It is `playbooks/design.md` steps 8 to 11 done carefully, at
the end.

A gate that passes is evidence of no known defect, not proof of quality. Look at the rendered surface
and walk its real path.

## 1. Establish the system

Read the project's design document, the tokens, the shared components, the patterns and the
neighbouring flows, or follow the project's coherent conventions where there is no formal system.
Classify each piece of drift before fixing it:

- a **missing token:** a value that should be reusable and is not in the system;
- a **one-off implementation:** a local version of something a shared component should provide;
- a **conceptual mismatch:** the surface behaves or reads differently from comparable areas of the
  product;
- a **local defect:** incomplete or inconsistent in this place only.

Fix the cause at the narrowest correct level: a token is added once, not patched in three places; a
one-off is replaced by the shared component. Ask when a binding system rule cannot be inferred.

## 2. Gather the evidence

- **Use the feature yourself** in the running product at its representative sizes: the widths and
  themes `project.md` names, with its capture command; on native, the shipped device classes. Check
  that it is complete, meets the quality bar, and holds with real states, content lengths, roles and
  input methods.
- **Measure alignment** through the session's browser tool: left edges per region, insets, gaps
  against the scale, baselines in rows, hairlines on whole pixels. Fix real findings at their shared
  style or layout root, then measure again to confirm they cleared.
- **Read the last critique** of this surface from its evidence folder (`design/review/critique.md`
  saves it), if one exists and the surface has not been rebuilt since. Fold its P0 and P1 findings
  into this pass and name the record you read. If none exists, or the surface changed since, run an
  independent pass.

## 3. Triage

Fix what breaks use before what looks wrong, in this order:

1. broken or blocked tasks, data loss, misleading state, inaccessible paths;
2. missing loading, empty, error, success, disabled and permission states;
3. flow, hierarchy, adaptation and design-system drift;
4. visual and motion inconsistencies;
5. code and asset cleanup.

Do not perfect one corner while the rest is below the same bar.

## 4. Polish the whole path

- **Flow and hierarchy:** match the neighbouring mental models, terms, disclosure, navigation and save
  patterns. Make the primary task and the current state obvious without flattening everything to one
  weight. Join arrival, transition, empty and recovery states without seams a person trips on.
- **Layout and type:** align to the grid and the spacing scale optically as well as mathematically,
  with tight groups and generous separation. Keep same-role type identical. Test measure, wrapping,
  translated length, zoom, font loading and every supported window size.
- **Colour, pictures and icons:** semantic tokens in both themes; text, control and focus contrast
  checked in every state; one icon family, optically aligned; pictures with set aspect ratios (no
  layout shift) and text alternatives.
- **Interaction and state:** default, hover, focus, active, disabled, loading, error and success all
  complete; visible keyboard focus; a logical tab order; labels; proper targets. Motion coherent,
  interruptible and purposeful, without animation added just to make polish visible. Test long,
  missing, translated, offline, slow and permission-limited content.
- **Words and code:** terms, capitalisation, punctuation and factual text consistent; ask before
  changing a claim. Remove debug code, dead styles and duplication the polish itself created; replace
  one-offs with shared components; promote only truly reusable values to tokens.

## 5. The checklist

Before showing a person, every line is true or written down as not done.

**Arithmetic, by hand on one card or panel** (`playbooks/design.md` step 9):

- [ ] insets equal on all sides, on the 4 px grid;
- [ ] baselines on the grid; two or three left edges per region;
- [ ] hit targets 24 px or more (44 on touch);
- [ ] text contrast AA; marks and focus rings 3:1.

**The floor** (`design/craft/craft-floor.md`):

- [ ] no refused default and no tell from `design/review/tells.md` left on the surface;
- [ ] selection colour, caret, scrollbars, focus rings and tabular figures themed, not browser
  defaults;
- [ ] every requirement of the brief present and findable within seconds.

**States** (`design/craft/states.md`):

- [ ] each state in the surface's inventory captured once;
- [ ] the longest real name and the largest real number shown without spill or clipping;
- [ ] every destructive action has undo or a named confirmation.

**Words** (`design/craft/words.md`):

- [ ] every control names its action; every error names the problem and the fix;
- [ ] units once and in the right place; unknown says unknown; no number without a source.

**Use** (`playbooks/design.md` step 11):

- [ ] the whole task done with the mouse, then with the keyboard alone;
- [ ] with reduced motion on;
- [ ] in the dark theme;
- [ ] at the narrowest supported window and at 200 % zoom;
- [ ] under touch where the product supports it;
- [ ] the console free of errors and warnings during all of it.

**Motion** (`design/motion/`):

- [ ] nothing moves at rest;
- [ ] every animation interruptible, quick, and gone under reduced motion except what carries state.

## 6. Verify and finish

Walk the complete path once more with mouse, keyboard and touch across every supported window size,
or device class and orientation on native. Confirm every state, zoom, contrast, focus, screen-reader
name, the console, layout shift, interaction latency, image loading, the supported browsers or
operating systems, and agreement with the project's design document and the scope.

Run the gates `project.md` names. Fix real defects; write down only narrow, deliberate exceptions;
finish with a clean diff, free of accidental churn and temporary files.

When this pass clears every priority issue of the critique it read, mark that critique's findings as
fixed in its record (`design/review/critique.md`, "Since the last run" uses this). Never mark a record
you did not read, or one whose P0 or P1 findings remain.

Then capture the "after" pictures and report as `playbooks/design.md` asks: what was checked, what
was not, and what is left.

Source: adapted from impeccable reference/polish.md, with parts of reference/craft-floor.md, Apache-2.0; changed for jstack.
