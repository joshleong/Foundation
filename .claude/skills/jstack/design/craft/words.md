# Words in the interface

Use this when the text on a surface makes a person guess: a vague button, an error that names no
fix, an empty state that says "nothing here", a tooltip that repeats its label, a unit on every row
or on none, the same thing called two names. Rewrite so the person knows what happened, what
matters and what to do next. Keep the factual meaning, the product's terms and its voice. The house
style for all writing is `writing.md`; this file is its form inside a product.

## Audit the language

Read the whole path of an interaction, not isolated strings. Find:

- ambiguous nouns, verbs and actions;
- internal jargon or assumed knowledge;
- vague labels, outcomes and system states;
- missing consequences, recovery or timing;
- inconsistent terms and capitalisation;
- redundant headings, introductions, helper text and confirmations;
- text that breaks at realistic widths or in translation;
- tone that ignores stress, risk, success or urgency.

Infer the audience and the task from the product and the surrounding interface. Ask before
changing a factual claim, a legal meaning, or a term that may be the domain's own.

## Set the message hierarchy

For each state, decide:

1. the one fact the person needs now;
2. the action available next;
3. the context that changes the decision;
4. the tone for this moment.

Say each idea once. If the heading already explains the state, the line under it adds something
new or goes.

## Actions and navigation

- **A verb and its object** when the outcome is not already obvious: "Export runs", "Add column",
  "Delete layer". A label says what will happen, not the gesture that triggers it ("Open", not
  "Click here").
- **One verb per action across the product.** Remove or delete, close or dismiss, save or apply:
  choose once and keep it.
- **Sentence case** for labels, menu rows, buttons, titles and tabs, unless `project.md` says
  otherwise.
- **A command that opens more input ends in an ellipsis** ("Rename…", "Export as…"); one that acts
  at once does not.
- **Destructive actions name the object and the consequence.** Prefer undo to confirmation when
  recovery is safe (`design/craft/states.md`). When a confirmation is needed, the message and the
  button name the action: "Delete 14 runs?" with a button "Delete 14 runs", never "Yes", "No",
  "OK" or "Submit".
- **Icon-only buttons** have an accessible name that is the same words a visible label would use,
  and a tooltip with them.

## Labels and forms

- **Persistent labels.** A placeholder is an example ("e.g. 12.5"), never the label; it disappears
  as soon as the person types.
- **Requirements before submission:** format, range, eligibility, stated next to the field, not
  revealed by an error.
- **Explain why** information is asked for only when it is not obvious.
- **Required and optional** marked by one consistent rule (mark the smaller set).
- **Validation** says what needs attention and how to correct it, without blaming the person
  ("Enter a width between 10 and 500 mm", not "Invalid input"). Keep the instruction near the field
  and announce the error to assistive technology.

## Errors and permissions

An actionable error answers three things:

1. what failed;
2. why, when it is known and useful;
3. how to recover, or what alternative remains.

"Could not save the drawing: the server did not answer. Your changes are kept here. Try again."

- Never show an internal code as the primary message; put it in a detail a person can copy for
  support.
- Never promise a cause or a resolution the system cannot know.
- Treat privacy, payment, deletion, lost access and blocked work seriously: warmth is welcome,
  jokes are not.
- A permission message says why, who can grant access, and what the person can still do.

## Loading, empty and success

- **Loading** names the real operation ("Loading 2,400 rows", "Rendering frame 12 of 90") and sets
  an honest expectation when the wait is long. Show determinate progress when the system knows it;
  never invent progress.
- **Empty states** tell apart first use, no results, an active filter, no permission and failure.
  Each explains the state and gives the next useful action ("No runs match 'failed' in the last
  week. Clear the filter").
- **Success** confirms the outcome ("Exported 14 runs to runs.csv") and mentions the next
  consequence only when it changes what the person should do. A routine save needs a quiet mark, not
  a message.

## Help, hints and tooltips

- **Helper text answers an implicit question;** it never restates the control. A caption under a
  "Width" field that says "The width" goes.
- **A tooltip holds what the label cannot:** the full name of a truncated item, the action of an
  icon-only button and its shortcut ("Duplicate  Ctrl D"), the definition of a domain term, the
  reason a control is disabled.
- **A tooltip is never the only place for something essential.** It cannot be reached by touch and
  is easy to miss; an instruction a person must have goes on the surface.
- **Tooltips wait.** They appear after the pointer rests (about 500 ms for the first, then at once
  while moving between neighbours), on keyboard focus as well as hover, and they never cover the
  thing they describe.
- **Use the product's own tooltip,** never the browser's `title` attribute (`design/critique.md`,
  "Ours, and real").
- **Progressive disclosure for rare detail:** a "Learn more" link or an info mark, not a paragraph
  on the surface.
- **Link text makes sense out of context** ("Read the export formats", not "here").

## Units and numbers

- **The unit sits beside the figure,** smaller and muted, with a space: "12.5 kN", "3.2 s",
  "82 %" (`design/craft/type.md`).
- **In a table, the unit is in the header once** ("Load (kN)"), not on every row. Units on every row
  or on none is a tell (`design/review/tells.md`).
- **One unit per quantity per screen.** Do not mix mm and m, or seconds and milliseconds, in one
  view; convert, and let the person choose the system where the domain needs it.
- **Precision matches the measurement.** Never show more decimal places than the value supports;
  "12.50000 kN" claims a precision no sensor has.
- **Unknown says unknown.** Never a zero, a dash that could be read as a value, or a made-up
  placeholder number. Synthetic demonstration data is labelled as such.
- **Relative and absolute time:** "3 minutes ago" for recent events, with the exact time on hover;
  absolute dates for anything older than about a week, in the person's locale and time zone.
- **Ranges and counts** read naturally: "1 to 20 of 340", "4 of 12 done", and plural rules come
  from an i18n library, not from adding an "s".

## Voice and tone

The voice stays the same; the tone adapts to the moment. Plain language, without flattening the
terms the audience truly knows (an engineer knows "tolerance"; do not rename it "wiggle room").

- No marketing words in a tool (streamline, empower, supercharge, world-class, next-generation,
  cutting-edge). Name what the product does with a specific verb and noun.
- No staged cadence: not "Not a feature. A platform.", not a short rebuttal sentence closing every
  section.
- No dismissing things as "theatre". Say plainly what the thing does or does not do.
- No exclamation marks on routine outcomes.

## Accessibility and localisation

- Write complete, translatable messages rather than concatenated fragments.
- Keep variables and numbers structured so translators can reorder them.
- Allow for expansion instead of abbreviating early.
- Alt text carries a picture's information; a decorative picture has empty alt text.
- A screen reader's name for a control matches its visible label and its outcome.
- Never let punctuation, colour or an icon carry the message alone.

Keep a short glossary of the product's terms when inconsistency spans the product. Do not vary
words for effect in an interface: a person who reads "project" here and "workspace" there assumes
two things.

## Cut

- Shorter, without losing meaning or recovery.
- Active voice: "Save changes", not "Changes will be saved".
- No heading that restates the introduction, no introduction that restates the heading.
- A description is one sentence that says what the thing does for the person; disclaimers,
  licences and where keys are kept go in one muted line at the foot or behind an info mark
  (`design/panels.md`).
- A title is printed once per screen: a drawer whose bar names the tool does not print the name
  again under it.

## Verify

Read the flow in place and test:

- understanding without hidden product knowledge;
- what to do at every error, empty state and decision point;
- factual accuracy and consistent terms;
- scanning at the target widths and at 200 % zoom;
- long names, translated text, plurals and live values;
- accessible names and announced state changes;
- tone matched to the consequence and the moment.

The final text is as short as it can be without removing meaning or recovery. When it reads
cleanly, finish with `design/review/polish.md`.

Source: adapted from impeccable reference/clarify.md, with parts of reference/onboard.md, reference/distill.md, reference/craft-floor.md and the copy rules of its detector registry, Apache-2.0; changed for jstack.
