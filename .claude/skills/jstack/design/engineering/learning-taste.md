# Learning taste

Use this at the end of a design session, or when the person asks, to turn the session's design
corrections into written rules with their reasons, so the next session does not make the same
mistake. Every correction the person makes is taste the agent did not have; if it is not written
down, the next agent repeats it and the person corrects it again. This file finds those corrections,
turns each into a rule with its why, and writes it where the next agent will read it. It is the
working method behind `SKILL.md`'s "When the person corrects the work" and step 12 of **Design**
(`playbooks/design.md`). It writes rules only: it never changes component code, and it never adds a
rule the person did not express. `design/taste.md` is where jstack's own taste, learned this way,
already lives.

## Hard rules

1. **Only the person's taste.** Every rule traces back to something the person said, edited or
   confirmed. Never add a rule because it seems like good practice: that is your taste, and your
   taste is what the person was correcting.
2. **Never invent a why.** If the person gave no reason, propose one marked *inferred* and have it
   confirmed before writing. A wrong why is worse than none: the next agent extends the reasoning to
   cases it does not fit.
3. **Propose, then stop.** Present every candidate and write only what the person approves. A wrong
   rule repeats in every later session, exactly as the mistake would have.
4. **A check beats a sentence.** If a breach can be found by matching code (a banned value, a raw
   hex instead of a token, a forbidden property, a duration that is not a token), propose a lint
   rule, a token restriction or a test. A check runs every time. A sentence in a long file is skipped
   when the agent's context is full.
5. **Write for an agent that was not here.** No "as we discussed" or "the card from earlier". Name
   the class of component, the value, the token, the file.
6. **Quote exactly.** The person's own words are quoted as they said them, with the date, and kept
   apart from your reading of them (`writing.md`).

## Workflow

### Phase 1: collect corrections

Read the current conversation from the first turn. If the person names earlier sessions and you can
read their transcripts (Claude Code keeps them as JSONL under `~/.claude/projects/<project>/`), read
those too.

Explicit corrections are the minority. Look for all five signals:

| Signal | Example | What it tells you |
| --- | --- | --- |
| Explicit correction | "No, a tone step, not an outline" | The rule, often with the why |
| Silent edit | The person changed `duration: 400` to `200` in a file you wrote | Your default was wrong and their value is the rule. Find these from notices that a file changed outside your edits, or by diffing a file against what you last wrote |
| Repeated nudge | "Smaller." Then "Still too big." Then "OK." | Your default was off by the total distance. Record where they landed, not the steps |
| Revert or rejection | "Undo that", choosing variant B over A, deleting something you added | What not to do. The why is usually missing, so it goes to Phase 3's questions |
| Confirmed choice that is not obvious | "Yes, keep the bay outside the card's edge" | A choice a fresh agent might not repeat. Record it only if a fresh agent would plausibly do otherwise |

For each, capture the person's exact words (or the diff), what you had done, what they wanted
instead, and any reason they gave.

Skip what is not taste: functional bugs, content specific to one view ("the heading should say
Runs"), and corrections to your understanding of the task.

**Done when** every turn has been read and every correction is listed with its quote or diff.

### Phase 2: filter

Walk every correction through this tree:

```
Would a fresh agent building a DIFFERENT component in this repository make the same mistake?
├── No (a one-off: this view's colour, this panel's layout): Skipped
└── Yes
    ├── Does an existing rule cover it? Check the project's design document, CLAUDE.md or
    │   AGENTS.md, project.md, the jstack design chapters.
    │   ├── Yes, and it says the same thing: the rule failed. Rewrite it stricter
    │   │   (a number, a token, "never") instead of adding a duplicate.
    │   ├── Yes, and it contradicts: Conflict. Show both; the person picks.
    │   └── No: continue
    ├── Can a breach be found by matching code? Check candidate.
    │   Keep a one-line rule too, so the why is recorded somewhere.
    └── Did the person say it applies everywhere, not only here? Then it is a proposed change
        to the jstack source (project.md says where that is). Otherwise it is a project rule.
```

**Done when** every Phase 1 correction ends as Skipped, Rewrite, Conflict, Check candidate, or a rule
to generalise.

### Phase 3: generalise and find the why

Pick the narrowest level that would have prevented the mistake on the next, different component:

| Level | Example | Verdict |
| --- | --- | --- |
| Instance | "The run card gets a tone step, not an outline, when selected" | Too narrow: it protects only this card |
| Class | "Selected cards, rows and chips show a tone step on the carrier and at most a 1 px ring, never a thick outline" | Write this |
| Universal | "Never use outlines" | Too broad: breaks focus rings and inputs |

If the same correction came up on two or more different components, that is evidence for the class
level. If two levels both seem right, ask.

Write the rule strictly: values and token names from this codebase, "always" or "never", no "prefer"
or "try to". Use softer words only when the person framed it as a preference.

Then the why. Use the person's reason, in their words, when they gave one. Otherwise write your best
candidate, mark it *inferred*, and put it in the questions.

**Self-test before proposing:** read only the rule and its why, then picture the original task.
Would an agent that knows nothing else produce what the person wanted? If it could still produce the
wrong version, the rule is too vague: add the value, the token or the exception.

**Done when** every kept rule has a level and a why marked as the person's or *inferred*.

### Phase 4: decide where it goes

```
Check candidate?
├── Yes: a lint rule, token restriction or test, plus a one-line rule in the design document
└── No
    ├── Is the design document's section for this subject over about 40 lines, AND relevant to
    │   only some tasks (motion rules do not matter when building a settings form)?
    │   └── Yes: move the whole section into its own chapter (a project chapter under
    │       project/, or the place project.md names) and leave a one-line pointer
    └── Default: the project's design document (project.md names it), under the matching
        section: Surfaces · Colour · Type · Spacing and layout · Motion · Interaction · Words
```

Create the document or the section if it is missing.

**Make sure it gets read.** A design document no agent loads changes nothing. If neither CLAUDE.md
nor AGENTS.md (nor `project.md`) points to it, propose adding this line to whichever the project
uses: `Before building or changing UI, read <the design document>.`

Entry format:

```md
## Surfaces

- **Selected cards, rows and chips show a tone step on the carrier and at most a 1 px ring, never a
  thick outline.**
  Why: a thick outline reads as an error and is the first sign a model drew it; a tone step keeps
  the object leading.
  <!-- 2026-11-12: "no, a tone step, not an outline" -->
```

The comment holds the date and the person's words. When a later correction conflicts, it shows which
rule is newer and what the person actually said.

### Phase 5: report and stop

Present the report below, then stop.

### Phase 6: write on approval

Write only the approved items. Show the resulting diff of the design document (and any chapter or
config). For a check, implement it and run it across the codebase. If it flags existing code, report
the count and ask whether it should warn or whether to fix the breaches. Never fix them without
asking, because that changes component code. A rule proposed for the jstack source goes to the
place `project.md` names, as a proposal; it is not written into the installed skill.

## Output

### Rules to add

| # | You said | Rule | Why | Where |
| --- | --- | --- | --- | --- |
| 1 | "no, a tone step, not an outline" | Selected cards show a tone step and at most a 1 px ring | A thick outline reads as an error; *inferred:* it hides the object | Design document, Surfaces |
| 2 | Changed `duration: 400` to `200` in `Dropdown.tsx` | Dropdowns open in 200 ms (the `--duration-menu` token) | *inferred:* 400 ms felt slow on a menu opened many times a day | Design document, Motion |

### Needs your answer

Each *inferred* why, each unclear level, and each everywhere-or-here question. One line each, with
your recommendation.

### Conflicts

The existing rule, the new correction, and which you would keep.

### Make it a check

Each check candidate with its exact implementation (the rule config or the test) and what it would
flag in the codebase now.

### Skipped

One line per skipped correction and why, so the person can override.

Close with: "Say `write all` or `write 1, 3`, and answer the questions above."

If the session had no taste corrections, say so in one line. That is a good result.

## Invocations

| Invocation | Behaviour |
| --- | --- |
| no argument | This session, the full workflow, stop at the report |
| a list of sessions, or "the last N" | Also read those transcripts |
| `write all` / `write 1, 3` | Write the approved items from the last report |
| `prune` | Read the design document and propose merges for duplicates, fixes for contradictions and stricter words for vague rules; the same propose-then-stop rule |

Source: adapted from Emil Kowalski's skills learn-taste, MIT; changed for jstack.
