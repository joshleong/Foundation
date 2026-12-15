# First use and discoverability

Use this for the first minutes with a tool and for everything a person has to find later: the first
run, the first empty state, a feature nobody discovers, shortcuts nobody knows, a hint that keeps
coming back. The job of first use is not to teach the product. It is to get the person to the
moment that proves the tool is worth their time, and then to teach the rest in place, when it is
needed.

## Understand the need

1. **The challenge:**
   - What are people trying to do here?
   - What is confusing about the current first minutes?
   - Where do people stall or leave?
   - What is the moment that proves the value (a first run finished, a first part that fits, a first
     board shared)?
2. **The people:**
   - Experience: new to the category, coming from a competitor, or experts?
   - Motivation: exploring, or required by work?
   - Time: five minutes between meetings, or an afternoon set aside?
   - What they already know: which conventions from other tools can be relied on?
3. **Success:**
   - The least a person must learn to succeed.
   - The one action that matters most (a first project, a first import, a first invitation).
   - How to tell it worked: time to that action, how many reach it, how many leave before it.

Get people to value as fast as possible, not through everything possible.

## Principles

- **Show, do not tell.** Working examples, not descriptions. Real functionality in the first run,
  never a separate tutorial mode. One thing at a time.
- **Optional where possible.** Experienced people can skip; nothing blocks the product; "Skip" is
  easy to find.
- **Time to value.** Front-load the most important concept; teach the 20 % that delivers 80 %; leave
  advanced features for discovery in context.
- **Context over ceremony.** Teach a feature when it is needed. Empty states are the best place to
  teach. Hints sit at the point of use.
- **Respect intelligence.** Do not patronise or over-explain; assume people know standard patterns.

## The first run of a tool

- **Open into the work.** The first screen is the product, not a welcome page. If something must be
  said first, it is one sentence on what this is, what the person will do now, and an honest time
  ("about two minutes"), with a way to skip.
- **Ask for the minimum.** Only what is needed to start; the rest later, each with the reason it is
  asked for, and smart defaults wherever possible.
- **One to three core concepts,** introduced by doing (place a card, run a step, wire two things),
  with progress shown when there are steps ("2 of 3").
- **A first success that is real.** A template, a sample project or sample data so the first action
  works on something; the result is the person's to keep or throw away. Sample data is labelled as
  sample.
- **Mark the first success** in proportion: a quiet confirmation and the next step, not confetti
  (`design/craft/less-and-more.md`, Delight).
- **Never again.** A returning person never sees the first-run flow; it is replayable from help.

## Empty states

A first-use empty state has all five parts; the other kinds need fewer.

1. **What will be here:** "Runs you start appear here."
2. **Why it matters:** "Each run keeps its log, its inputs and what it made."
3. **How to start:** one primary action, and at most one alternative ("Start a run", "Import a
   log").
4. **Something to look at:** an icon or small drawing from the product's own world, or the frame of
   the thing in its true shape (the aspect ratio that will be made, its guides) as
   `design/panels.md` asks; never a generic stock illustration.
5. **Help in context:** one link to the relevant help or a short example.

The kinds, and what each needs:

- **First use:** never used this feature. Lead with value and a template or sample.
- **Cleared by the person:** they emptied it on purpose. A light touch and one way to add again.
- **No results:** a search or filter found nothing. Name the query, suggest a change, offer to clear
  the filters.
- **No permission:** say why and how to get access.
- **Error:** it failed to load. Say what happened and offer to try again.

## Discoverability

A tool has more features than its surface can show. Make them findable without a manual.

- **A command palette** (Ctrl K or Cmd K, or the project's choice) that lists every command by its
  name and its synonyms, shows each command's shortcut beside it, and remembers recent commands.
  It is the one place an expert and a newcomer both reach everything.
- **Shortcuts are taught where the command lives.** Every menu row and every tooltip shows its
  shortcut ("Duplicate  Ctrl D"), so people learn them by use.
- **A shortcut sheet on `?`** (or the help menu), grouped by task, searchable, generated from the
  same table the shortcuts are registered from so it cannot drift.
- **Shortcuts follow the platform:** Ctrl on Windows and Linux, Cmd on macOS, the expected meanings
  for undo, redo, copy, paste, find, select all, close and save. Never take a shortcut the browser or
  the operating system owns. Show the right modifier for the platform.
- **Right-click menus and hover affordances** on desktop reveal actions in context; each has a
  keyboard and touch equivalent somewhere.
- **Affordances that say what they do.** A draggable thing looks draggable (a grip, a carrier you
  can grab, `design/cards.md`); a resizable edge shows its handle on approach; an editable value
  looks editable on hover.
- **An action that cannot be done here** is shown with a one-line reason where a person would look
  for it, not hidden (`design/panels.md`, Menus).

## Teaching in place

- **Contextual hints** appear the first time a person meets a feature, point at the element, give a
  brief explanation and its benefit, can be dismissed with "Do not show again", and may link to
  more.
- **What is new** is shown once, after an update, with what changed and why it matters, a way to try
  it at once, and a way to dismiss it.
- **Progressive disclosure:** a small marker on a new or unused feature; advanced options revealed
  as the person goes deeper, not all at once.
- **Inline help:** a `?` mark beside a complex control, a "Learn more" link in its tooltip, a
  keyboard hint on a search box (`Ctrl K`).

## Guided tours and practice

**Tours** fit complex interfaces, big changes to an existing product, and tools that need domain
knowledge. Spotlight one element at a time (dim the rest); three to seven steps at most per tour;
let the person click through freely; always a "Skip tour"; replayable from help. Make them
interactive (the person presses the real button), about the workflow ("Start a run"), not about the
parts ("This is the run button"), and give sample data so the actions work.

**Practice** fits concepts that are complex or unfamiliar, and work where mistakes are costly. A
sandbox with sample data; a clear goal ("Wire the sensor to the chart"); step-by-step guidance;
a check that the person did it; a moment that says they are ready.

## Storing what was seen

Keep "seen" and "dismissed" state per person and per version of the hint, so a shared machine does
not let one account's progress hide help from another, and a changed hint shows again.

```javascript
// Namespace keys by account and onboarding version
localStorage.setItem('onboarding-completed:v1:' + userId, 'true');
localStorage.setItem('hint-seen-export:v1:' + userId, 'true');
```

Where the product stores preferences on its server, keep them there instead, so they follow the
person across machines. Show first-run help once; respect every dismissal.

## Avoid

- a long first-run flow before the person can use the product;
- explaining the obvious;
- the same hint again after it was dismissed;
- blocking the whole interface during a tour;
- a tutorial mode cut off from the real product;
- everything up front instead of progressively;
- a hidden or hard-to-find "Skip";
- showing first-run help to a returning person.

## Verify

Watch real people where possible, or walk it as a newcomer from a clean account:

- **Time to the first real result:** short, and countable.
- **Understanding:** after the first run, can they say what the tool does?
- **Action:** do they take the next step?
- **Skips:** if most people skip, the flow is too long or not useful.
- **Completion:** if few finish, simplify.
- **Discovery:** can a person find a rarely used command by its name in the palette, and learn its
  shortcut from there?

When people reach the proving moment fast and do not leave, finish with `design/review/polish.md`.

Source: adapted from impeccable reference/onboard.md, Apache-2.0; changed for jstack.
