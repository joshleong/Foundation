# Perf issue

Use this for a one-off performance fix: something is slow, janky, heavy or hot, and one change
should bring it back. You own the measurement story. Plan, review, verify the numbers. Tie every
fix to a measurement; do not read source instead of measuring. For sustained improvement against a
metric rather than a one-off fix, use **Hillclimb** (`playbooks/hillclimb.md`).

1. **Capture a baseline trace** on the matching surface, driven the way `project.md` says to drive
   the app. Vet the baseline, and each later number, with **benchmark-checklist**
   (`skills/benchmark-checklist.md`) and **Explain the Number** (`principles/explain-the-number.md`):
   find what limits it, and rule out that it measured something other than the work you think.
2. **Trace the code to ground the hypotheses.** Do not claim a performance ceiling without running
   it first. Try the performance mantras in order, cheapest first:
   1. Don't do it. Stop work whose result nothing uses rather than making it cheaper.
   2. Do it, but don't do it again.
   3. Do it less.
   4. Do it later.
   5. Do it when they're not looking.
   6. Do it concurrently.
   7. Do it cheaper.

   When an earlier mantra meets the target, stop.
3. **Plan the fix from the trace.** If it crosses a function boundary, run **architect**
   (`skills/architect.md`) first. Delegate the implementation to a jstack worker on the model
   `harness.md` gives the perf-issue role (Opus at xhigh by default), with the reasoning level the
   job needs. Review the diff. Capture a post-fix trace. Apply **Sequence Work into Verifiable
   Units** (`principles/sequence-verifiable-units.md`): verify each attempt before trying the next.
4. **Parse and compare the artifacts** (JSON into sqlite, then a diff). "Inconclusive" or the
   wrong surface is not a pass: flag it.
5. **Cite the measurement** in the commit and in the PR, with the number ("330 s to 11.8 s").
6. **Stop, or open the PR on the person's word.** Pushing and opening a PR wait for the person's
   word for this task; with it, run **Opening a PR** (`playbooks/opening-a-pr.md`).

**Reply:** the baseline number, the post-fix number, the delta, and the artifact path.

Source: adapted from pstack skills/poteto-mode/playbooks/perf-issue.md, MIT; changed for jstack.
