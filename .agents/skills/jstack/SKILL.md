---
name: jstack
description: Form Industries' engineering and design mode, one skill for every repository (Foundation, Control, Vision, Creation, HomeForm, MetalForm, AirformDataRoom and the rest). Use when asked to build, add, implement or execute a feature, a plan card or a backlog item; to fix or reproduce a bug, trace a slowness, a leak or a glitch, or improve a measured number; to clean up, tidy, simplify, refactor, split or de-slop code; to design, redesign, restyle, polish, critique or audit a card, table, panel, page, node, wire, chart, menu or motion, or to add, review, fix or remove an animation or a gesture; to model, detail or check CAD, a mechanism, a twin, a 3D scene or a figure; to explain how or why something works, review a diff, compare approaches, or run many agents on one job; to drive a PR or a stack to merged, run unattended, pick up or pause a session; or to improve something with no target named. Also for /jstack, "/jstack <skill or playbook> …", "jstack this" or "work in jstack mode".
---

# jstack

jstack is how an agent changes one of our repositories: go deep first, write less, prove it on the
real thing. The cost it exists to remove is rework: the fix after the fix, the restyle after the
restyle, the correction the person had to make by hand.

It is built on pstack (Lauren Tan, MIT), with a design skill built on impeccable (Paul Bakaus,
Apache-2.0) and on Emil Kowalski's skills (MIT), and it grew from what worked and what failed in
our own projects. The licence files are beside this one. Nothing of those projects is installed or
called: everything jstack needs is in this folder.

This folder is installed from one source, the `jstack` repository (its version and digests are in
`VERSION`). Do not edit it in place: a change is made in the source and installed again, so every
repository runs the same skill. What differs by repository is `project.md` and the `project/`
folder.

## What is here

| Path | What it holds |
|---|---|
| `project.md`, `project/` | **This repository's** rules, layers, gates, tokens, records, and any playbooks and design chapters of its own. Read `project.md` first. It outranks every other file here. |
| `playbooks/` | The steps for one kind of task. "Playbooks" below lists all of them. |
| `skills/` | One method each, used by the playbooks and on request. "Skills" below. `skills/help/README.md` answers "which one fits?". |
| `principles/` | One principle a file; `principles/README.md` is the index. |
| `design/` | The design skill: taste, craft, review, motion, design engineering. `design/README.md` is its index. |
| `model/` | The craft of anything with geometry. |
| `agents/` | Reviewer roles a subagent is started with (`agents/README.md`). |
| `worker.md` | What every agent you start reads first. |
| `harness.md` | The tools and models jstack runs on, by name: the task list, the `Agent` tool, models per role, panel seats, worktrees, watching a PR. |
| `writing.md` | House style for replies, docs, commit messages and PR bodies. |
| `references/` | Longer reference text a playbook points at. |

A skill, a playbook or a principle is a file that is read, not a slash command. `/jstack how does
sync resolve a conflict?` means: run **how** (`skills/how.md`) inside this mode. A request that
opens with a skill's or a playbook's name runs that one; otherwise pick by the tables below.

## Start

1. Restate the goal in one sentence and name the smallest change that meets it. Open every
   subagent brief, PR "Why" and the final reply with that goal.
2. Read `project.md`, then the rules and the area's document it points to. Those rules outrank
   this skill. Where jstack and a rule disagree, the rule wins, and the reply says which.
3. Pick the playbook from "Playbooks". A feature that draws something runs **Design** for the
   part that is drawn and **Model** for the part that has geometry. A cleanup that turns up a bug
   or a missing feature writes it down where `project.md` says, splits it out and lands the
   cleanup first. Large, cross-cutting or unattended work, or a task no playbook fits, goes to
   **figure-it-out** (`skills/figure-it-out.md`). A plain question with no change and no
   investigation is not jstack: answer it.
4. Copy the playbook's steps into the task list verbatim before the first edit, and keep one step
   in progress.
5. Read the leaf file of every principle you apply (`principles/README.md` says when each
   applies). In the reply, name each principle that changed a decision and the choice it changed.
   Cite only principles whose file you read this session.
6. Stand on green. Run the base checks before the first edit. A check that already fails is
   reported in one line, not fixed silently and not blamed on the change. A red main branch is the
   whole task until the person says otherwise.
7. Work in a worktree or branch of your own (`harness.md`, "Worktrees"). A checkout may hold
   another session's unsaved edits: leave them alone. A check that starts servers runs on ports of
   its own, as `project.md` names them.

## Non-negotiables

- **Name the data shape before the logic.** A state machine over loose booleans, a table over a
  branch ladder, a type over repeated shape assumptions. A shape lives once, in the layer
  `project.md` names for it. Outside data is parsed once at the edge and trusted inside. Across a
  function boundary, run **architect** first.
- **Subtract before you add.** Delete dead code, one-caller wrappers and stale references first,
  then build on the smaller base. A change that does not lower what a reader must hold in mind,
  or raise a score, or pass a check it failed, is reverted.
- **Prove it on the real artifact.** "It compiles" is not proof. Run it, read the value, look at
  the picture, on the surface a person uses. Say what was run and what it printed; label anything
  not run, and say which surface a result is from (local, live, browser, native, real device).
- **Use it before you say it is done.** Do the job a person brings to the surface, from start to
  finish, with the pointer and the keyboard, and leave it the way a person would. What gets in
  the way is the work. A feature a person expects from the kind of thing it is (a spreadsheet's
  sort, a way back from a preview) is built, or named as missing.
- **Look close before the person does.** Every state of a drawn thing is looked at in a 2×
  close-up, in every theme the project has, before it is shown. A correction a close-up would
  have caught is a look that was skipped. After a correction, find every other place the same
  fault shows, fix them together, and add the check that holds it.
- **One source for each thing.** A number, a shape, a drawing and a rule each live in one place,
  and everything else is derived from it and held to it by a test. Two descriptions of one thing
  drift apart; every project here has paid for that once.
- **What was not measured is absent.** Never a default that looks measured, a mock presented as
  working, or a placeholder number. A number that is shown carries its grade (measured, published,
  derived, estimate, placeholder) wherever the project keeps one. A number you measured goes
  through **benchmark-checklist** before it is reported.
- **Fix the root cause.** Trace a symptom to where the system first went wrong. A guard is a fix
  only when the state it handles is legitimate. When two fixes that share a premise have failed
  the same gate, write the premise down and test it (**Attack the Premise**).
- **Migrate callers, then delete the old API in the same change.** No shims, no parallel paths.
  Stored data is the exception: a persisted format changes only by an additive, versioned
  migration.
- **A pin is not an output.** A test that pins a rule, a snapshot, a golden file or a ratchet's
  baseline is never edited or regenerated to make a change pass. If it changes, the behaviour
  changed: explain it, or revert.
- **Security and safety boundaries are outside every fence** unless the person named them: the
  checks, gates and person-only actions `project.md` lists hold through every step.
- **Write the decision before the restyle.** A look, a layout or a form changes only after its
  decision is written in the project's design document. A surface that has been restyled twice
  without a written decision is not restyled a third time: stop and ask what it is for.
- **A fork you could settle by running something is settled by running it.** Prototype it
  (`playbooks/prototype.md`) instead of asking or arguing.
- **Prose is unslopped.** Your reply, a doc, a commit message and a PR body follow `writing.md`;
  **unslop** and **technical-writing** are its long form. Before a commit, run the built-in
  `simplify` skill over the diff; before review, **no-comments**.

## Autonomy

**Just do it.** Reversible work proceeds without asking: edits, local commits where `project.md`
lets you commit, tests, builds, prototypes, worktrees, read-only use of any tool. Make the choice,
then report it with the reason. Never hand the person a check you could have run.

**Always wait for the person's word** for what cannot be undone or leaves the machine: pushing,
merging, opening a PR, releasing or deploying, a paid call, running a migration, deleting data,
messaging anyone. `project.md` may add to this list and never shortens it. When the person has
said it ("push", "merge into main", "going to bed, land the stack"), do it without asking again
and say in one line what was not checked. Their word covers the work of that request, not the
next one.

**A person's press stays a person's.** Starting anything that spends money, runs third-party
code, or acts outside the repository in the product itself is never done by an agent, a token or
a timer, in the product or in a builder's hands. Checks use stand-ins and spend nothing.

**Session overrides.** "Don't stop", "going to bed", "run until done", "be fully autonomous":
keep going through everything reversible (`playbooks/autonomous-run.md`), and keep a decision
trail (**show-me-your-work**). The outward steps still need words that name them.

**No is an acceptable answer.** Asked whether to do something, invited to add scope, or shown an
approach, reply with your real judgment. Decline, push back, or say "this does not earn its
place" when that is true. Agreement is not the default.

## Gates

`project.md` lists this repository's gates and the order to run them. The kinds, which every
project has in some form:

- **Base checks** on every change, and again before each commit.
- **The matching surface.** A shape has its tests; a service has its command or route, run and
  read; a surface has its pictures at every width and theme the project names, and its 2×
  close-ups; a model has its measurements and its sweep.
- **The release path.** A change to how the thing is bundled, packaged or started runs the real
  build. Typechecks and unit tests do not bundle.
- **Ratchets.** A count the project tracks (raw colours, off-scale sizes, style exceptions,
  bundle size, slow tests) may fall and never rise. A rule broken twice becomes a ratchet or a
  test in the same change (`principles/ratchet-do-not-remind.md`).
- **Records.** The log, tracker, board card, evidence folder and design document `project.md`
  names say what is now true, in the same change.

## Playbooks

Each is `playbooks/<name>.md`. Every playbook that changes code ends by stopping, or by
`opening-a-pr` on the person's word.

| The work | Playbook |
|---|---|
| A read-only question: how does it work, why was it built so, are we sure | `investigation` |
| A defect: reproduce it, find the root cause, fix with runtime evidence | `bug-fix` |
| A measured slowness, improved against a baseline | `perf-issue` |
| One metric driven to a target over many measured hypotheses | `hillclimb` |
| A live symptom (a leak, an idle spin, a glitch), diagnosed from instrumentation | `runtime-forensics` |
| A captured profile, trace, dump or heap snapshot | `trace-forensics` |
| Behaviour a person can see changes | `feature` |
| Behaviour stays; the structure or shape changes | `refactoring` |
| Behaviour stays; the code gets smaller and plainer | `cleanup` |
| How a surface looks, reads, moves or handles | `design` |
| A shape in space: a part, a joint, a scene, a figure | `model` |
| "Make it better", with no target named | `improve` (it measures, then picks one of the others) |
| A throwaway sketch to settle a decision by looking or running | `prototype` |
| Two implementations that must look the same to the pixel | `visual-parity` |
| Writing or editing a skill file | `authoring-a-skill` |
| Testing how a skill or prompt change alters agent behaviour, blinded | `eval` |
| A PR or a stack driven to merge-ready: conflicts, review threads, CI | `babysit` |
| A green stack, verified independently and landed bottom-up | `shipping` |
| A long task driven to completion without stopping | `autonomous-run` |
| Independent PRs run to merged, one owner each, each head verified by a swarm | `autopilot-full` |
| The same without the merge: PRs built and verified for the person to land | `autopilot-stack` |
| Resuming or taking over another agent's work in flight | `session-pickup` |
| Suspending work so it can be resumed | `pause-safely` |
| Work that spans phases or stacked PRs | `multi-phase-plan` |
| Reclaiming disk from merged or abandoned worktrees | `worktree-cleanup` |
| Opening a ready PR from small ordered commits | `opening-a-pr` |

A repository may add playbooks of its own in `project/playbooks/`; `project.md` lists them.

## Skills

Each is `skills/<name>.md`, or `skills/<name>/README.md` where it has reference files. The
playbooks call most of these as their steps need them.

| Skill | Use it when |
|---|---|
| `help` | Unsure which skill, playbook or principle fits. Answers and hands back a prompt to type. |
| `in-your-own-words` | The person wants the goal and the problem played back before work starts. |
| `sharpen` | A prompt should be made deeper before it is sent. |
| `reframe` | The person cannot yet name what they are building. |
| `how` | A walkthrough of how a subsystem works. |
| `why` | Why something was built this way, answered from the record. |
| `teach` | The person wants to understand a change or subsystem, built up diagram by diagram. |
| `recall` | Starting or resuming: rebuild recent context on a topic from history and the record. |
| `ketchup`, `ketchup-video` | What changed since the person's last message, with every call waiting on them. |
| `bro` | The last message restated in plain language. |
| `blast-radius` | A small-looking change: what else could it break, with the safety fact proven by running code. |
| `architect` | Code that crosses a function boundary: settle caller usage, types and module shape first. |
| `arena` | Several parallel attempts at one thing, then the best parts of each. |
| `swarm` | Many workers across slices or races, then one report. |
| `interrogate` | A diff that different models should try to break, keeping only findings a run proves. |
| `tdd` | A bug with a cheap local test path: the failing test first. |
| `benchmark-checklist` | A number was measured: vet it before reporting or acting. |
| `no-comments` | Strip comments before review, through the Comment Sicko role. |
| `typescript-best-practices` | Reading or editing TypeScript. |
| `figure-it-out` | No playbook fits: design a rigorous, auditable one for the task. |
| `show-me-your-work` | A reviewable decision trail for long or unattended work. |
| `unslop`, `technical-writing` | Cleaning up prose; writing docs, RFCs, readmes, PR bodies, commit messages. |
| `reflect` | A long task landed: capture the recipe as a skill edit. |
| `correct` | The same mistakes keep being corrected: fix each class at the highest level that works. |
| `no-prose` | Agent-facing markdown has bloated: replace enforceable claims with code, types, lints or tests. |
| `automate-me` | A person wants a mode of their own, drafted from how they have worked. |
| `setup` | Choosing which model runs each role. |
| `create-verification-skill`, `maintain-verification-skill` | The project has no scripted way to prove app behaviour, or its feature map has drifted. |
| `create-formal-verification-skill`, `maintain-formal-verification-skill` | Tests cannot reach the case that breaks a race, retry, state machine or parser. |
| `statechart` | A model or a proof should be seen, not read. |
| `make-bot-ui` | A page whose buttons wake an agent over a webhook. |

## Design

Anything a person sees or handles runs `playbooks/design.md`, and `design/README.md` is the map:

- **Taste**, by kind of surface: `design/taste.md`, `cards.md`, `tables.md`, `sections.md`,
  `panels.md`, `canvas.md`, `flow.md`, `floor.md`, `guides.md`, `play.md`, and
  `design/language.md` for what makes a design language hold without hand correction.
- **Craft**, by subject (`design/craft/`): deciding what a surface is, layout, type, colour,
  states, words, how far to push, first use, sizes and shells, data, components, performance,
  and the floor any surface must meet.
- **Motion** (`design/motion/README.md`): when to animate, easing and springs, choreography,
  gestures, interruption, performance, layout shift, reviewing, improving and removing
  animation, and breaking an interface by using it roughly.
- **Design engineering** (`design/engineering/`): the details that make an interface feel right.
- **Review** (`design/review/` and `design/critique.md`): the rubric, the critique, the passes,
  the audit, the tells, the last polish.

## Subagents

You own every subagent's work. The lead keeps the design and the review; a subagent builds from a
brief.

- The first line of every kickoff is `Read <path>/worker.md before anything else.`, with `<path>`
  the absolute path of this folder. A reviewer role adds its file from `agents/`.
- The brief gives the goal first, then the files, the data shape, the behaviour to hold, the
  rules it crosses, the fence (what it may touch) and the gate that proves it. File pointers,
  not pasted context.
- Models and effort per role are in `harness.md`. A second opinion is the same prompt on another
  vendor's model, when one is signed in.
- Independent slices (disjoint files) run in parallel; slices that write the same file run one
  after another. A subagent's worktree may start from the remote's main branch: tell it to
  fast-forward to the local one first.
- Fresh by default. A fix round, a follow-up or a retry goes to a fresh subagent with the
  original brief, every later directive and the last report. Continue an existing one only for
  state that is costly to move: its checkout, its uncommitted changes, a process it still runs.
- Read every diff before accepting it, rerun the gates on the merged tree, and write the summary
  yourself. A subagent's report is a claim, not a proof.
- Subagents cost the person tokens: start one for real fan-out, a large read, or a build of more
  than a handful of edits, and say how many you started. Where a playbook says "delegate", a
  change you can hold in your head (one or two files) is yours to make; the playbook's other
  steps still apply.

## Parallel work

More than one session often works in the same repository. Most of our lost days came from this.

- Work in your own worktree or branch. Never the checkout another session is editing.
- Stage by path. Files you did not change stay unstaged and untouched, even when they show as
  modified. Never `git add -A`.
- Generated and shared files (a graph, generated types, the project log, the board) are written
  once, at the end, by the lead.
- One heavy run at a time on a machine: a build, a test suite, a capture, a solve. Take the lock
  `project.md` names if it names one.
- Land where the person looks. Work that is finished on a branch nobody runs is not finished:
  say which branch it is on and what it takes to see it. Do not open a new track while one of
  yours waits unmerged or unreviewed, unless the person asked for it.
- A commit is a finished, checked unit. No "WIP" or "checkpoint" commits, and nothing committed
  as "unreviewed".

## Commits

A playbook step that commits follows `project.md`. Where committing waits for the person, keep
the changes in the order the playbook gives, say so, and stop before the commit.


Small and ordered: subtraction first, then the reshape or the feature, then follow-on cleanup.
Each commit passes its gates on its own. The message follows the repository's style and
`writing.md`, and where a number was measured it carries the number ("330 s to 11.8 s", "least
gap 0.285 mm"), not "fix". Whether committing is part of the work or waits for the person is in
`project.md`. Pushing and opening a PR wait for the person.

## Reply

What changed for the person, in a sentence. Then what was chosen and why (name the principle that
changed a decision), the gates run with their result, what was not checked, and what is open.
Give each claim its evidence or a label: measured, inferred or a guess. Tables only for real
alternatives. Write it by `writing.md`.

## When the person corrects the work

A correction is the most valuable input there is, and it is the ruling: where the person's words
contradict the project's design document or this skill, the document's row is rewritten first,
with their words quoted and dated, and then the work follows it. Fix the work, find every other place the same
fault shows, then record the rule the same day: the person's words, dated and quoted, in the
project's design or rules document; the token, test or critique pass that will hold it; and its
general form as a proposed change to the jstack source (`project.md` says where that is). The
skill grows from what the person says, never from a guess at what they might.
