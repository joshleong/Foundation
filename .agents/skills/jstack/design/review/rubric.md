# Critique rubric

The scoring guide for the design review in `design/review/critique.md` (Assessment A): cognitive
load, the ten heuristic scores, the personas, and how these sit beside the seven design scores of
`playbooks/design.md` step 4. A jstack worker running Assessment A is given this file's path; a
critique run inline reads it whole. The score bands and the P0 to P3 severities are in
`design/review/critique.md`, where the report uses them.

## Cognitive load

Cognitive load is the total mental effort an interface asks for. Overloaded people make mistakes,
get frustrated and stop. In a tool used all day, the cost compounds: a small extra effort on a
frequent task is paid hundreds of times.

### Three kinds

**Intrinsic: the task itself.** The complexity of what the person is doing (setting tolerances on an
assembly, wiring a flow). It cannot be removed, but it can be structured:

- break a complex task into separate steps;
- give scaffolding (templates, defaults, examples);
- disclose progressively: show what is needed now, keep the rest a step away;
- group related decisions together.

**Extraneous: bad design.** Effort caused by the interface. Remove it ruthlessly; it is pure waste.
Common sources:

- navigation that makes the person build a mental map;
- unclear labels that force a guess;
- visual clutter competing for attention;
- inconsistent patterns that prevent learning;
- steps between intent and result that need not be there.

**Germane: learning.** Effort spent building understanding. This is good load; it leads to mastery.
Support it with:

- progressive disclosure that reveals complexity gradually;
- consistent patterns that reward learning;
- feedback that confirms understanding;
- first use that teaches by doing (`design/craft/first-use.md`).

### The checklist

Check the surface against these eight:

- [ ] **Single focus:** can the person do the primary task without competing elements pulling at
  them?
- [ ] **Chunking:** is information in digestible groups (four items or fewer a group)?
- [ ] **Grouping:** are related items visibly together (nearness, a shared tone, a hairline)?
- [ ] **Visual hierarchy:** is it clear at once what matters most?
- [ ] **One thing at a time:** can the person settle one decision before the next?
- [ ] **Few choices:** are decisions simplified (four or fewer visible options at a decision point)?
- [ ] **Working memory:** does the person need to remember something from another screen, panel or
  tab to act here?
- [ ] **Progressive disclosure:** is complexity revealed only when needed?

**Score:** count the failures. 0 or 1: low load (good). 2 or 3: moderate (address soon). 4 or more:
high load (a critical fix).

### The working-memory rule

People hold about four items in working memory at once (Miller's law as revised by Cowan, 2001). At
each decision point, count the distinct options, actions or pieces of information the person must
weigh together:

- **four or fewer:** within limits;
- **five to seven:** at the edge; group or disclose progressively;
- **eight or more:** overloaded; people skip, mis-click or give up.

In practice:

- **Action buttons:** one primary, one or two secondary, the rest in a menu.
- **Top-level navigation:** five or fewer items, the rest grouped under clear categories.
- **A toolbar:** groups of four or fewer, parted by space (`design/craft/layout.md`, Toolbars).
- **An inspector:** sections of four to six rows, the rare ones folded.
- **A menu:** one page of about seven rows (`design/panels.md`, Menus).
- **Help and long text:** one reading path; related links gathered into one block at the end, not
  scattered through it.

Expert tools may knowingly exceed these where the expert's own chunking carries the load (a
spreadsheet's ribbon, a CAD tool's palette); then grouping, consistency and the command palette do
the work the limit would.

### Common violations

1. **The wall of options.** Ten or more choices at once with no hierarchy. Fix: group into
   categories, mark the recommended one, disclose the rest.
2. **The memory bridge.** The person must remember something from step 1 to finish step 3. Fix: keep
   the context visible, or repeat it where it is needed.
3. **The hidden navigation.** The person must build a mental map of where things are. Fix: always
   show where they are (the active tab, the open item marked, breadcrumbs, progress).
4. **The jargon barrier.** Technical or internal terms force translation. Fix: plain words; define a
   domain term inline when it cannot be avoided.
5. **The noise floor.** Every element has the same weight; nothing stands out. Fix: one primary
   element, two or three secondary, everything else muted.
6. **The inconsistent pattern.** Similar actions work differently in different places. Fix: one
   pattern per kind of action.
7. **The multi-task demand.** The interface asks for reading, deciding and navigating at once. Fix:
   sequence it; one thing at a time.
8. **The context switch.** The person jumps between screens, tabs or dialogs to gather what one
   decision needs. Fix: put the information for each decision in one place.

## The ten heuristics

Score each of Nielsen's ten usability heuristics from 0 to 4. Be honest: 4 means truly excellent, not
"good enough". Most real interfaces land between 20 and 32 of 40.

### 1. Visibility of system status

Keep people informed about what is happening, through timely feedback.

**Check:** loading shown during async work; confirmation of actions (saved, sent, deleted); progress
on multi-step and long operations; where the person is (active states, the open item); validation
feedback inline, not only on submit; live state of runs, syncs and connections.

| Score | Criteria |
|---|---|
| 0 | No feedback; the person guesses what happened |
| 1 | Rare feedback; most actions produce no visible response |
| 2 | Partial; some states shown, major gaps remain |
| 3 | Good; most operations give clear feedback, minor gaps |
| 4 | Excellent; every action confirms, progress is always visible |

### 2. Match between system and the real world

Speak the person's language; follow real conventions; order information naturally.

**Check:** familiar terms (no unexplained jargon); an order that matches expectation; recognisable
icons and metaphors; language fit for the audience (an engineer's terms for engineers); the object
shown as the object (`design/taste.md`, the twin).

| Score | Criteria |
|---|---|
| 0 | Pure technical jargon, alien to the people who use it |
| 1 | Mostly confusing; needs inside knowledge to use |
| 2 | Mixed; some plain language, some jargon leaks through |
| 3 | Mostly natural; an occasional term needs context |
| 4 | Speaks the person's language fluently throughout |

### 3. User control and freedom

People need a clear way out of unwanted states without a long detour.

**Check:** undo and redo; cancel on forms and dialogs; Esc leaves the top overlay
(`design/panels.md`, Anything that takes over the screen); a clear way back; easy clearing of
filters, search and selection; a way out of long or multi-step processes.

| Score | Criteria |
|---|---|
| 0 | People get trapped; no way out without reloading |
| 1 | Hard exits; obscure paths to escape |
| 2 | Some exits; main flows have them, edge cases do not |
| 3 | Good control; people can leave and undo most actions |
| 4 | Full control; undo, cancel, back and escape everywhere |

### 4. Consistency and standards

People should not wonder whether different words, situations or actions mean the same thing.

**Check:** one term per thing; the same action has the same result everywhere; platform conventions
followed; visual consistency (colour, type, spacing, components on tokens); the same gesture means
the same thing.

| Score | Criteria |
|---|---|
| 0 | Inconsistent everywhere; several products stitched together |
| 1 | Many inconsistencies; similar things look or behave differently |
| 2 | Partly consistent; main flows match, details diverge |
| 3 | Mostly consistent; an occasional deviation, nothing confusing |
| 4 | Fully consistent; a cohesive system, predictable behaviour |

### 5. Error prevention

Better than a good error message is a design that prevents the problem.

**Check:** confirmation or undo before destructive actions; constraints that prevent invalid input
(pickers, steppers, units in the field); smart defaults; clear labels; autosave and draft recovery;
guards against acting on the wrong selection.

| Score | Criteria |
|---|---|
| 0 | Errors are easy to make; no guardrails |
| 1 | Few safeguards; some inputs validated, most not |
| 2 | Partial; common errors caught, edge cases slip |
| 3 | Good; most error paths blocked in advance |
| 4 | Excellent; errors nearly impossible through constraints |

### 6. Recognition rather than recall

Reduce memory load. Make objects, actions and options visible or easy to retrieve.

**Check:** options visible, not buried; help in context (tooltips, inline hints); recent items and
history; autocomplete; labels with icons (not icon-only navigation); a command palette that finds
commands by name.

| Score | Criteria |
|---|---|
| 0 | Heavy memorising; people must remember paths and commands |
| 1 | Mostly recall; many hidden features, few visible cues |
| 2 | Some aids; main actions visible, secondary hidden |
| 3 | Good recognition; most things discoverable, little to memorise |
| 4 | Everything discoverable; people never need to memorise |

### 7. Flexibility and efficiency of use

Accelerators, invisible to newcomers, speed up the expert.

**Check:** keyboard shortcuts for common actions, shown where the command lives; a command palette;
customisable layout (pane sizes, columns, density); recent items and favourites; bulk and batch
actions (multi-select, apply to all); power features that do not complicate the basics.

| Score | Criteria |
|---|---|
| 0 | One rigid path; no shortcuts or alternatives |
| 1 | Limited; few alternatives to the main path |
| 2 | Some shortcuts; basic keyboard support, few bulk actions |
| 3 | Good accelerators; keyboard use, some customisation |
| 4 | Highly flexible; several paths, power features, customisable |

### 8. Aesthetic and minimalist design

No irrelevant or rarely needed information. Every element serves a purpose.

**Check:** only what is needed at each step; a clear hierarchy directing attention; colour and
emphasis used for meaning; no decorative clutter; focused regions; no tells
(`design/review/tells.md`).

| Score | Criteria |
|---|---|
| 0 | Overwhelming; everything competes equally |
| 1 | Cluttered; much noise, hard to find what matters |
| 2 | Some clutter; the main content clear, the edges noisy |
| 3 | Mostly clean; focused, minor noise |
| 4 | Every element earns its pixel |

### 9. Help people recognise, diagnose and recover from errors

Errors in plain language, naming the problem precisely, suggesting a fix.

**Check:** no codes as the message; the specific problem ("Width must be under 500 mm", not "Invalid
input"); an action that recovers; the error shown at its source; the person's work kept (the form
not wiped, the drawing not lost).

| Score | Criteria |
|---|---|
| 0 | Cryptic errors; codes, jargon or no message at all |
| 1 | Vague; "Something went wrong" with no guidance |
| 2 | Clear but unhelpful; names the problem, not the fix |
| 3 | Clear with suggestions; the problem and the next step |
| 4 | Full recovery; pinpoints the issue, suggests the fix, keeps the work |

### 10. Help and documentation

Even when the system is usable without docs, help is easy to find, task-focused and short.

**Check:** searchable help; help in context (tooltips, hints, a `?` mark); organised by task, not by
feature; short and scannable; reachable without leaving the current work; a shortcut sheet.

| Score | Criteria |
|---|---|
| 0 | No help anywhere |
| 1 | Help exists but is hard to find or irrelevant |
| 2 | Basic help; docs exist, not in context |
| 3 | Good; searchable, mostly task-focused |
| 4 | Excellent help in context; the right information at the right moment |

A heuristic that truly does not apply to the surface (help on a single readout, say) is marked
`n/a` with a one-line reason, and the total is out of 4 times the number scored.

## The seven design scores and how they map

`playbooks/design.md` step 4 scores a surface 1 to 10 on seven things, and its loop stops on them
(every score at or above the score target, `score_target` in the dials; every score capped by
`first_minute_cap` while a first-minute defect stands). The heuristics above do not replace them:
the seven scores gate the design loop and are compared before and after; the heuristics locate
which kind of failure holds a score down and name the fix. Report both.

| Design score (1 to 10) | Fed by | Look at |
|---|---|---|
| Answers its question | H8, H2, cognitive load (single focus), the specificity verdict | the one-second pass; cover the name |
| Hierarchy | H8, cognitive load (visual hierarchy, noise floor) | squint; type roles |
| Alignment | H4 (visual consistency) | edges, insets, the grid |
| Density | H8, H7, cognitive load (chunking, few choices) | per-region information against frequency of use |
| Words | H2, H9, H10 | labels, errors, empty states, units |
| Narrow widths | the audit's responsive dimension (`design/review/audit.md`) | captures at every width, zoom, touch |
| States | H1, H3, H5, H9 | every state in the inventory, captured |

To read one against the other, a heuristic score corresponds to a band of the ten-point scale:

| Heuristic | Design score band |
|---|---|
| 4 | 9 to 10 |
| 3 | 7 to 8 |
| 2 | 5 to 6 |
| 1 | 3 to 4 |
| 0 | 1 to 2 |

When several heuristics feed one design score, the lowest of them sets the ceiling of its band: a
surface with H1 at 2 cannot score "States" above 6, however good its other states look. Never
average the two systems into one number.

The severities line up with the playbook's ranks as well: **P0** is a **broken** finding that
blocks the task; **P1** is a **broken** finding with a workaround, or a **loud** tell a person meets
in the first minute; **P2** is the rest of **loud** and all of **loose**; **P3** is **minor**. Any P0,
and any P1 met in the first minute, applies the first-minute cap.

## Personas

Walk the interface as five kinds of people. Each exposes failures a single "design director" view
misses. Pick the two or three that fit the surface (the table below), walk the primary action as
each, and report specific red flags, not generic concerns.

### 1. The impatient expert: "Alex"

**Profile:** expert with similar tools; expects efficiency; hates hand-holding; finds shortcuts or
leaves.

**Behaviour:** skips all onboarding; looks for keyboard shortcuts at once; tries to multi-select,
batch-edit and automate; is frustrated by steps that feel unnecessary; gives up if anything is slow
or patronising.

**Questions:** can Alex do the core task in under 60 seconds? Are there shortcuts for common actions,
shown where the commands are? Can onboarding be skipped entirely? Do overlays leave on Esc? Is there
a power path (shortcuts, bulk actions, a command palette)?

**Red flags:** forced tutorials; no keyboard path for primary actions; slow animations that cannot be
skipped; one-at-a-time workflows where batch would be natural; redundant confirmations for low-risk
actions.

### 2. The first-timer: "Jordan"

**Profile:** has never used a tool of this kind; needs guidance at each step; leaves rather than
puzzles it out.

**Behaviour:** reads every instruction; hesitates before pressing anything unfamiliar; looks for
help constantly; misreads jargon and abbreviations; takes every label literally.

**Questions:** is the first action clear within five seconds? Do icons have words? Is there help at
decision points? Does the wording assume knowledge? Is there a clear back or undo at every step?

**Red flags:** icon-only navigation; unexplained jargon; no visible help; an unclear next step after
an action; no confirmation that an action worked.

### 3. The person who relies on access features: "Sam"

**Profile:** uses a screen reader (VoiceOver, NVDA, JAWS) and the keyboard only; may have low vision,
a motor impairment or a cognitive difference.

**Behaviour:** tabs through the interface in order; relies on accessible names and heading
structure; cannot see hover states or visual-only cues; needs real contrast (4.5:1); may zoom to
200 %.

**Questions:** can the whole primary flow be done by keyboard? Is every interactive element
focusable with a visible focus ring? Do pictures and canvases have text alternatives? Does contrast
meet AA? Are changes (loading, saved, errors) announced?

**Red flags:** pointer-only interactions (drag with no keyboard alternative); missing or invisible
focus; meaning by colour alone; unlabelled fields or buttons; time limits without extension;
custom components that break the screen reader's flow.

### 4. The stress tester: "Riley"

**Profile:** methodical; pushes beyond the happy path; probes for gaps.

**Behaviour:** tests edges deliberately (empty, very long, special characters); enters unexpected
data (emoji, right-to-left text, a paste from a spreadsheet); goes back, reloads mid-flow, opens two
windows; looks for gaps between what the interface promises and what happens; records problems
carefully.

**Questions:** what happens at 0 items, 1,000 items, a 200-character name? Do error states recover,
or leave the interface broken? Is state kept on reload mid-task? Do any features seem to work but
produce wrong results? How does it handle a paste of 500 rows?

**Red flags:** features that seem to work but fail silently; errors that expose internals or leave
the interface broken; empty states with no guidance; work lost on reload or navigation; similar
interactions that behave differently.

### 5. The interrupted person on a small screen: "Casey"

**Profile:** on a tablet in a workshop, a phone between meetings, or a laptop snapped to half the
screen; interrupted often; maybe on a slow connection.

**Behaviour:** uses a thumb or a narrow window; leaves mid-task and returns later; switches apps
often; little attention to spare; types as little as possible.

**Questions:** are primary actions within reach (lower on a phone, visible in a narrow window)? Is
state kept when they leave and return? Does it work on a slow connection? Do forms use defaults and
autocomplete? Are touch targets at least 44 by 44?

**Red flags:** important actions out of reach; progress lost on switching away; long text entry where
a choice would do; heavy assets on every view; small or crowded targets.

### Choosing personas

| Surface | Personas | Why |
|---|---|---|
| Canvas, editor, viewport | Alex, Sam, Riley | speed, keyboard paths for pointer work, edge cases |
| Table, data grid | Alex, Riley, Sam | bulk work, pasted data, keyboard navigation |
| Inspector, settings | Jordan, Sam | clear labels, form access |
| Dashboard, monitoring | Alex, Sam, Casey | scanning, contrast, a glance on a small screen |
| First run, setup | Jordan, Casey | confusion, interruption |
| Form, wizard | Jordan, Sam, Casey | clarity, access, small screens |
| Chat, collaboration | Casey, Riley, Sam | interruption, concurrent edits, announcements |

### Personas from the project

If `project.md` or the project's documents describe who uses the product, derive one or two more
personas from them:

1. Read the description of the people who use it.
2. Find the main kind of person the five above do not cover (a site engineer on a tablet, an
   operator watching a line all shift).
3. Write the persona in this shape:

```
### [Role]: "[Name]"

**Profile:** two or three characteristics taken from the project's own description.

**Behaviour:** three or four specific behaviours of that audience.

**Red flags:** three or four things that would lose this person.
```

Only when the project describes real people. Do not invent an audience; use the five above when
there is nothing to go on.

Source: adapted from impeccable reference/critique-rubric.md, Apache-2.0; changed for jstack.
