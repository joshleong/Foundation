# Arena

Use for "arena this" or "throw it in the arena", and when one attempt at a non-trivial artifact
would lock in the wrong shape: a design, an API, a prompt, a plan, a hard function. It spawns N
parallel candidates at the same task, picks a base, and grafts the strongest parts of the losers
into it.

Open the session's task list with one entry per phase (Frame, Fan out, Cross-judge, Pick, Graft,
Verify) before launching anything.

## Phase A: Frame

Every candidate gets the same prompt, so the prompt is the contract.

1. **State the artifact** each candidate is producing: a file, a sketch of types, a plan, a patch.
2. **Derive the rubric:** three to six concrete, gradeable criteria for what success looks like on
   this task. It is the picker's tool in Phase D. Candidates see only the task, never the rubric.
3. **Pick the runners** from the panel seats in `harness.md`. Each seat is one candidate; the list
   length sets the count, and at least two runners run.
   - A seat on another vendor's model (ChatGPT through the Codex CLI, Gemini through its CLI) runs
     only when that CLI is signed in on this computer, and the way `harness.md` says to drive it.
     If it is not signed in, drop the seat, keep at least two runners, and say so.
   - If the `Agent` tool rejects a model value, use the nearest valid value of the same family or
     drop the seat, keep at least two runners, and say so.
   - Spawn more runners for several design directions, and repeat one model when the work is bound
     by generation rather than judgment.
   - Set each runner's reasoning effort as `harness.md` says for panel seats.
4. **Give each candidate its own output location:** a git worktree where possible (the `Agent`
   tool's worktree isolation), otherwise its own folder under the session's scratch folder,
   `arena-<slug>/candidate-<n>/` (**Separate Before Serializing Shared State**,
   `principles/separate-before-serializing-shared-state.md`). A harness worktree may start from the
   remote's main branch rather than the local one, so the brief's first step brings it to the
   commit the lead names and reports `HEAD`.

## Phase B: Fan out

Spawn all N candidates in one message, so they run in parallel. Each prompt starts
`Read <absolute path>/worker.md before anything else.` and then gives the task, the path to the
shared grounding (files to read, not their contents pasted in), its own output path, and the
instruction to produce the artifact and a short rationale naming the alternatives it considered and
what it rejected.

A seat from another vendor runs through its CLI with `Bash`, in the background, read-only, as
`harness.md` says. It cannot write to a worktree: its answer file is its output, and the lead copies
it into that candidate's output location. Give it the same task text, with the file paths it should
read in place of anything that would be pasted.

If a candidate produces no output, proceed with N-1 and note the dropout.

## Phase C: Cross-judge

After all Phase B candidates complete, spawn one read-only judge on a vendor other than the lead's
own model: the first signed-in other-vendor seat (`harness.md`, "Panel seats from other vendors").
Fable and the other Claude models are one vendor for this check, so a Fable seat never counts as the
other-vendor judge. If no other vendor's CLI is signed in, the judge runs on the cross-judge default
`harness.md` names, and the synthesis note says the vendor check did not run. If you do not know the
lead's model, use the first real seat and say the same. If the judge's model is rejected, use the
nearest valid value of the same family, then the next eligible seat, or skip the judge, and say so.

While you read in Phase D, the judge scores each candidate, by path label rather than by model name,
on each rubric criterion and recommends a base.

## Phase D: Pick a base

Read every candidate end to end before picking. Score each against the rubric criterion by
criterion, not on holistic feel, and compare with the cross-judge when Phase C ran one. Agreement on
the base confirms the pick. Disagreement means one of you is biased or the rubric was ambiguous:
read both rationales before deciding.

Pick the base a future maintainer can extend most easily without breaking invariants. When two feel
tied, prefer the cleaner boundary or the smaller API (**Laziness Protocol**,
`principles/laziness-protocol.md`).

## Phase E: Graft

Walk each losing candidate once more for what is worth porting into the base: usually one or two
things per candidate, not most of it. Fold each graft in by hand, so the result stays coherent under
one mental model (**Redesign from First Principles**,
`principles/redesign-from-first-principles.md`). Do not paste mechanically.

If the candidates converge on one shape, that is strong agreement. Note it and ship the consensus
shape; no graft is needed. If they wildly diverge, Phase A was under-specified. Reframe and rerun
rather than averaging the divergence.

## Phase F: Verify

Verify the synthesized artifact like any other output (**Prove It Works**,
`principles/prove-it-works.md`), with the gates `project.md` names. If verification finds a problem
the arena missed, either Phase A was wrong (reframe and rerun) or a candidate caught it and you
missed the graft (go back to Phase E). Do not paper over it.

## Outputs

One synthesized artifact, with a short synthesis note alongside naming:

- the base and why;
- the cross-judge's verdict, or that Phase C skipped the judge and why;
- each graft with its source candidate;
- what was rejected and why;
- any convergence or dropouts, and any seat dropped because its CLI was not signed in;
- the verification result.

Clean up the candidates' worktrees and scratch folders once the synthesis is verified, unless the
person asked to keep them.

Source: adapted from pstack skills/arena, MIT; changed for jstack: seats come from `harness.md`, other vendors run only through a signed-in CLI.
