# Figure it out

Use for "figure it out", and when no narrower playbook fits: a large migration, an ambitious
multi-part change, or work a person reviews after stepping away. It designs an auditable playbook
for the task, scales rigour to it, runs a hypothesis loop, and logs the decisions.

When the task matches no playbook, design one. The deliverable before any code is the workflow
itself: a sequence of phases that scales rigour to the task, runs the scientific method, and leaves
a decision trail a person can audit after stepping away.

## Start

Open the session's task list. Its first item is to read the principles index
(`principles/README.md`). Then add the phases below as tasks.

## Phase A: Frame

Ground first, then commit. Do not start the run until you can state:

- **The definition of done as a falsifiable predicate** (**Prove It Works**,
  `principles/prove-it-works.md`): what will be true, on which surface, checked by which command or
  capture.
- **Scope, quantified:** rough units and effort, plus the blockers grounding surfaced. "About 100
  components and roughly 75 hours, and 5 things to sort out first" is a scope; "the whole app" is not.
- **The rigour level, biased high.** One-way doors and a high blast radius get more. Reversible,
  low-stakes steps get less. Rigour is gates and artifacts, not "try harder".

Present the framing and the tradeoffs before committing to a long run. Reversible work proceeds
(**Never Block on the Human**, `principles/never-block-on-the-human.md`), but a multi-hour run earns
one checkpoint with the person. Anything that waits for the person's word (pushing, merging,
messaging, spending) is listed in the framing as a step that will wait.

## Phase B: Design the workflow

Decompose into atomic, independently landable units. Sequence the riskiest unknown first. Scaffold
and verification come before features (**Foundational Thinking**,
`principles/foundational-thinking.md`).

- **Build the verification harness before the work,** with the baseline captured from the
  pre-change state, so each check reads as "old value against new value" (**Score Before and
  After**, `principles/score-before-and-after.md`).
- **For a change across the whole application,** write the standard and its check before the sweep
  (**Write the Standard Before the Sweep**, `principles/write-the-standard-before-the-sweep.md`).
- **For one-way-door design decisions,** run **architect** (`skills/architect.md`), which runs
  **arena** (`skills/arena.md`) for a large or contested design. Skip it for mechanical work whose
  shape is already concrete. A second arena over a settled design is over-engineering (**Laziness
  Protocol**, `principles/laziness-protocol.md`).
- **Decide what fans out.** Parallelize only across seams, and give each worker its own worktree or
  branch (**Separate Before Serializing Shared State**,
  `principles/separate-before-serializing-shared-state.md`; **swarm**, `skills/swarm.md`). Do not
  over-fan. Set each subagent's model and effort for its job as `harness.md` says.
- **Where a step is mechanical, build the tool** that does it (**Build the Lever**,
  `principles/build-the-lever.md`).
- **Write the designed phase list down.** That list is what the person reviews.

Then execute the design. Add its steps to the task list as concrete items between the Phase C and
Phase D entries. Run each under the Phase C loop discipline, and weave the Phase D log through them,
a row as each step lands, rather than saving the whole trail for the end.

## Phase C: Run the loop

Each unit is an experiment. State the hypothesis, make the smallest change, measure against the
predicate on the real artifact, keep it if it advanced, revert it if it did not. Verify each unit
before starting the next instead of batching checks at the end (**Sequence Work into Verifiable
Units**, `principles/sequence-verifiable-units.md`).

- **Verify by inspecting the artifact, never a self-report.** When something passes too easily,
  suspect the observation method before the system.
- **Pair delegated work with a judge.** If a worker games the gate, reset and harden the contract,
  and give the retry to a fresh worker. If the gate itself is wrong, fix the gate in its own change
  rather than routing around it.
- **A verdict is VERIFIED, NOT VERIFIED or INCONCLUSIVE.** Inconclusive is not a pass. Do not hide a
  negative.
- **When two fixes on one premise fail,** stop and test the premise (**Attack the Premise**,
  `principles/attack-the-premise.md`).
- **When passes stop moving the predicate,** stop and say so (**Stop at Diminishing Returns**,
  `principles/stop-at-diminishing-returns.md`).

## Phase D: Keep the audit trail

Log the run with **show-me-your-work** (`skills/show-me-your-work/README.md`). Work of this size is
usually ambitious enough to commit the trail so the reviewer can read it with the change. The trail
plus the diff is what lets the person come back and trust the work.

## Phase E: Verify and hand back

Check the whole against the Phase A predicate on the real product, not just the harness, and on the
surface the person uses (**Land Where the Person Looks**,
`principles/land-where-the-person-looks.md`). Encode any recurring correction as a gate, a lint rule,
a check or a script (**Encode Lessons in Structure**, `principles/encode-lessons-in-structure.md`).

**Reply:** the playbook you designed, the rigour level and why, the decision-trail path, what is
verified against the predicate, what waits for the person's word, and what is still open.

Source: adapted from pstack skills/figure-it-out, MIT; changed for jstack.
