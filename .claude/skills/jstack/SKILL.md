---
name: jstack
description: Foundation's engineering mode for cleaning up code and building features, adapted from pstack, with a designer playbook (cards, tables and what is picked, wires and ports, isometric floors, physical interaction) and playbooks for putting work on the plan board, hosting a company app in a machine, and leading many agents. Use when asked to design, redesign, restyle or polish a card, table, section, wire, panel or motion in Foundation, to clean up, tidy, simplify, refactor or de-slop code in Foundation, to build, add, implement or execute a feature, a plan-board card (docs/plan.json) or a SPEC §7 issue, to add work or cards to the board for other agents, to run Creation, Control, Vision or the Data Room inside a VM or machine in a section and pull its data into primitives, or to use many agents or a swarm to build things or grids, keep the grids and film the work. Also for /jstack or "work in jstack mode".
---

# jstack

jstack is how an agent changes Foundation: go deep first, write less, prove it on the real thing.
It is adapted from pstack (Lauren Tan, MIT, `https://github.com/cursor/plugins/tree/main/pstack`;
the notice is in `LICENSE-pstack`). The same skill runs in Control, Vision and HomeForm; only the
gates and rules differ by repo. Nothing of pstack is installed or called.

Files next to this one:

- `playbooks/feature.md`: new or changed behaviour.
- `playbooks/cleanup.md`: the same behaviour in less, simpler code.
- `playbooks/design.md`: how something looks, reads or handles. The taste it applies is in
  `design/`: `taste.md`, `cards.md`, `tables.md`, `sections.md`, `flow.md`, `floor.md`, `play.md`,
  `panels.md`, `guides.md`, `critique.md`, and `project.md` for this repository's tokens and gates.
- `playbooks/board.md`: putting work on the plan board as cards another agent can pick up.
- `playbooks/host.md`: one of the company's apps in a machine in a section, its data out and in.
- `playbooks/swarm.md`: leading many agents, and a swarm that builds grids on a stage, filmed
  and kept.
- `principles.md`: the principles the playbooks cite, by name.
- `writing.md`: how replies, docs, commit messages and PR bodies are written.

## Start

1. Restate the goal in one sentence and name the smallest change that meets it. Open every
   subagent brief and the final reply with that goal.
2. Pick the playbook. Behaviour a person can see changes: `feature`. It does not: `cleanup`.
   How a surface looks, reads or handles is the work (a card, a port, a wire, a panel, a motion):
   `design`; a feature that draws something new runs `design` for the part that is drawn. A
   cleanup that turns up a bug or a missing feature splits it out and lands the cleanup first.
   Work for others to pick up: `board`. A company app run inside a section: `host`. Many agents
   asked for by the owner: `swarm`, with each builder on `feature`, `design` or `host`.
   A question with no change is not jstack: answer it.
3. Copy the playbook's steps into the task list verbatim before the first edit, and keep one
   step in progress.
4. Read `CLAUDE.md` (the invariants), `SPEC.md` §3 and §7 for the area, `DESIGN.md` for anything
   drawn, and the area's doc in `docs/` (`timeline.md`, `chatform.md`, `server.md`, …). Those
   rules outrank this skill. Where jstack and a rule disagree, the rule wins.
5. If the work is a plan-board card, move it to Doing in `docs/plan.json` before the first edit.
6. The checkout at `C:\Dev\Foundation` is shared with other sessions. Work in a worktree of your
   own (`git worktree add ../Foundation-<slice> -b <card-id> main`), leave another session's
   unsaved edits alone, and run browser checks on moved ports (`E2E_SERVER_PORT`,
   `E2E_CLIENT_PORT`, `E2E_SLACK_PORT`, `E2E_MESHY_PORT`, `E2E_APP_PORT`, `E2E_T3_PORT`).

## Non-negotiables

- **Name the data shape before the logic.** A state machine over loose booleans, a table over a
  branch ladder, a type over repeated shape assumptions. A board's shape lives once, in
  `packages/protocol`; the server parses at the route or socket and trusts inside; the client
  draws what it is given.
- **Subtract before you add.** Delete dead code, one-caller wrappers and stale references first,
  then build on the smaller base. A cleanup that does not lower what a reader must hold in mind
  is reverted.
- **Prove it on the real artifact.** "It compiles" is not proof. The proof for each kind of change
  is in "Gates" below. Say what was run and what it printed; label anything not run.
- **Fix the root cause.** Trace a symptom to where the system first went wrong. A guard is a fix
  only when the state it handles is legitimate.
- **Migrate callers, then delete the old API in the same change.** No shims, no parallel paths.
- **The invariants hold through every step.** A cleanup that moves a write path, a route or a tool
  keeps its `request_id`, its `confirm`, its viewer check and its person-only gate, and the test
  in `apps/server/test` that pins each one passes unchanged. A test that pins an invariant is
  never edited to make a change pass.
- **Use it before you say it is done.** Do the job a person brings to the surface, from start to
  finish, with the pointer and the keyboard, and leave it the way a person would. What gets in the
  way is the work ("please test for this in the future"). A feature a person expects from the kind
  of thing it is (a spreadsheet's sort, a way back from a preview) is built, or named as missing.
- **Look close before the owner does.** A correction of his that a 2× close-up would have caught
  is a look that was skipped. After a correction, find every other place the same fault shows, fix
  them together, and add the check that holds it.
- **Ask only for what cannot be undone.** Reversible choices are made, then reported with the
  reason. Pushing (a push to `main` is a desktop release), merging, `npm run plan:push` (it writes
  public issues), deleting data or messaging anyone waits for the person's word. When he has said
  it ("push", "merge into main"), do it without asking again, and say in one line what was not
  checked (the packaged app). His word covers the work of that request, not the next one.
- **A person's press stays a person's.** Starting a machine, a council session, a paid call or
  anything that leaves Foundation is never done by an agent, a token or a timer, in the product or
  in a builder's hands. Checks use the scripted runtime and stand-ins and spend nothing.

## Gates

Run the ones the change touches, in this order, and fix before moving on:

- Every change: `npm test` and `npm run typecheck`. A failing test at the base is reported in one
  line, not fixed silently. Before a commit: `npm run check` (adds `check:security` on the diff).
- Server: the route or tool's test in `apps/server/test`, including the invariant tests for the
  area (`chat*.test.ts`, `timeline.test.ts`, `network.test.ts`).
- Interface: tokens only (`packages/ui/src/tokens.css`). A new or changed component is shown on
  `#/design` first. Run `npm run dev`, open http://localhost:1430 (`?rafshim` in a hidden pane),
  and look at it in day and in night. Screenshots go in `docs/evidence/<date>_<slice>/`.
  Then run the `design` playbook's look (steps 7 and 8): it ends when a pass on the screenshots
  finds nothing above minor.
- Behaviour across people, layouts or frames: the matching spec in `apps/client/e2e`
  (`npm run e2e -w @foundation/client -- <spec>`). A surface that animates: `PERF_GPU=1 … -- frames`.
- Docs: SPEC §3 status and §7 say what is now true, in the same change. A new route, tool or
  setting is in the area's doc.

Never commit `.private/`, a token, a sealed key, a person's data or anything under `data/`. The
repo is public: a commit message or doc never describes an unfixed security gap.

## Subagents

The lead keeps the design and the review; a subagent writes code only from a brief that names the
files, the data shape, the behaviour to hold, the invariants it crosses and the gate that proves
it. Give each brief the goal first and a pointer to this file. Independent slices (disjoint files)
run in parallel; slices that write the same file run one after another. A worktree starts from
`origin/main`: tell the builder to fast-forward to local `main` first. Read every subagent's diff
before accepting it, and write the summary yourself. When the owner asks for many agents,
`playbooks/swarm.md` is the run. A retry goes to a fresh subagent with the
original brief and the last report, not to the one that failed.

## Commits

Small and ordered: subtraction first, then the reshape or the feature, then follow-on cleanup. Each
commit passes `npm test` and `npm run typecheck` on its own. Messages follow the repo's style (one
plain sentence of what changed for a person, as in `git log`), say how it was checked, and follow
`writing.md`. Commit only when the person asked; push and open a PR only when they asked for that.

## Reply

What changed for the person, in a sentence. Then what was chosen and why (name the principle that
changed a decision), the gates run with their result, the card's column, and what is open. Tables
only for real alternatives. Write it by `writing.md`.
