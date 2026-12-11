# Hillclimb

Use this for sustained, iterative improvement of one measurable thing against a target: a load
time, a frame budget, a bundle size, an eval score, a solve time. A one-off fix is **Bug fix**
(`playbooks/bug-fix.md`) or **Perf issue** (`playbooks/perf-issue.md`). This is the loop. You own
the metric and the experiment's integrity. Supervise and review; delegate the attempts.

The core discipline: one change, one measurement, keep or revert. Never stack untested changes,
and never claim a win from reading the code (**Prove It Works**, `principles/prove-it-works.md`).

1. **Ground the workload and the architecture before choosing the metric.** Trace the target, name
   the realistic workload dimensions that can move the result (data size, history, state,
   concurrency), and select a case that reproduces the person's complaint. If no case reproduces
   it, fix the repro instead of hillclimbing. Then fix one metric, the direction that counts as
   better, and a checkable stop predicate that pairs a target with a floor on attempts, so a lucky
   early win cannot end the run ("at least 50% better than baseline and at least 10 iterations" is
   this shape). Use the person's numbers when given; otherwise agree them.
2. **Build the measurement harness, prove its sensitivity, then freeze it** (**Build the Lever**,
   `principles/build-the-lever.md`). Run contrasting realistic workloads and confirm the target case
   reproduces the symptom while easier cases separate as expected. If the harness cannot tell them
   apart, revise the workload or the metric. Vet the harness with **benchmark-checklist**
   (`skills/benchmark-checklist.md`) before you freeze it, and make it print its error count and a
   count of the work done (**Explain the Number**, `principles/explain-the-number.md`). Once
   frozen, one repeatable command emits the metric, sampled enough to clear the noise (the median
   of N, not a single run). Record the baseline metric and a green run of the regression gate (the
   tests that must keep passing) before any change.
3. **Open the decision log** with **show-me-your-work** (`skills/show-me-your-work/README.md`): a
   `decision.tsv`, one row per attempt, with the columns id, hypothesis, change, before, after,
   delta, tests, verdict (kept or reverted), note. Read it before each attempt. Keep it out of the
   tree (ignored by git, or in the session's scratchpad).
4. **Ground each hypothesis in the architecture model from step 1,** so it names a specific
   mechanism ("defer X off the boot path because it blocks first paint"), not "try memoizing
   something". For a performance metric, order the hypotheses by the performance mantras in step 2
   of **Perf issue**. Borrow only their order, not that step's stop rule.
5. **Loop, one hypothesis per iteration:**
   - Hand the change to a jstack worker on the model `harness.md` gives the hillclimb role (Opus at
     xhigh by default), with a tight scope and the reasoning level the job needs. Supervise and
     review the diff rather than typing it (**Guard the Context Window**,
     `principles/guard-the-context-window.md`). When several independent hypotheses are live, fan
     them out to parallel workers, each in its own worktree (**Separate Before Serializing Shared
     State**, `principles/separate-before-serializing-shared-state.md`; `harness.md`, "Worktrees").
     Run one heavy measurement at a time on one machine, so two workers do not skew each other's
     numbers.
   - Measure before and after with the frozen harness, and run the regression gate.
   - Accept only when the metric moves past the noise and the gate stays green. Otherwise revert
     the change in full. A tweak that "might help" is not kept.
   - One commit per accepted fix, staging only the files you changed (`git add <files>`, never
     `-A`). Log the row either way, kept or reverted.

   Each iteration ends in a check before the next begins (**Sequence Work into Verifiable Units**,
   `principles/sequence-verifiable-units.md`). If the run is unattended, borrow only the wake
   mechanism from **Autonomous run** (`playbooks/autonomous-run.md`), not its stop rule.
6. **Push past the first plateau.** On a stall, or several rejects in a row, pivot the category,
   combine near-misses, re-read the source, or try something more radical before concluding the
   hill is climbed. Correctness and simplicity outrank the number. Revert a win that breaks
   behaviour, and keep a simplification that holds the number (**Laziness Protocol**,
   `principles/laziness-protocol.md`).
7. **Stop when the predicate is met,** or when the remaining ideas are marginal and not worth their
   cost. Do not relax the predicate to meet it, and do not quit while cheap untried hypotheses
   remain. If you are stuck, surface it instead of spinning.
8. **Stop, or open the PR on the person's word.** The accepted commits stay stacked in the order
   they landed. Pushing and opening a PR wait for the person's word for this task; with it, run
   **Opening a PR** (`playbooks/opening-a-pr.md`).

**Reply:** the metric and target, baseline to final with the percentage delta, the iterations run
(kept against reverted), each accepted fix on one line, the `decision.tsv` path, and the best idea
you would try next if pushed further.

Source: adapted from pstack skills/poteto-mode/playbooks/hillclimb.md, MIT; changed for jstack.
