# Bug fix

Use this when behaviour is wrong: a crash, a wrong value, a broken flow, a regression. You own the
task. Plan, review, verify. Delegate the investigation and the fix to jstack workers and stay in
the lead when the bug spans more than one or two files or needs a large read; a bug you can hold
in your head is yours to trace and fix, by the same steps. Pick each worker's model and reasoning level for its job (`harness.md`, "Models").

Be scientific. Every line that ships traces to runtime evidence. A belt-and-braces change that
"might help" is a hypothesis, not a fix, and it does not ship. When evidence refutes a hypothesis,
revert what it motivated. The smallest change the evidence justifies ships, nothing more.

1. **Reproduce it yourself** on the matching surface, driven the way `project.md` says to drive the
   app, even when a debug or instrumentation protocol says to ask the person to reproduce it. Ask
   the person only with a stated, specific reason the driver cannot reach the target, and only
   after driving it as far as it goes. If it will not reproduce directly, synthesize the trigger,
   tighten the conditions, or instrument until it fires.
2. **Binary-search the cause.** Form the candidate hypotheses, then rule them out until one
   survives. Seed them with a trace of the affected subsystem and **why** (`skills/why.md`) for the
   regression history. Each pass, take the split that cuts the most remaining problem space, get
   runtime evidence, eliminate. When program state is unclear, add instrumentation or logging and
   read it as the code runs. Do not guess. Drive a long or stubborn hunt on a loop (`harness.md`,
   "Waiting and loops"). Two or more fixes that share one premise and failed the same gate mean
   the premise is wrong: write it down and test it directly before another fix (**Attack the
   Premise**, `principles/attack-the-premise.md`). Confirm the surviving mechanism with runtime
   evidence before step 3's **architect** or an **interrogate** fan-out. Trace the symptom to the
   first place the system went wrong (**Fix Root Causes**, `principles/fix-root-causes.md`); a
   guard is a fix only when the state it handles is legitimate.
3. **Plan the fix.** If it crosses a function boundary, run **architect** (`skills/architect.md`)
   first. Delegate the implementation to a jstack worker on the model `harness.md` gives the
   bug-fix role (Opus at xhigh by default), with a specific scope.
4. **Verify on the same surface.** The original repro now passes. "Inconclusive" or the wrong
   surface is not a pass: flag it. Unit tests show branch behaviour, not the absence of the bug.
5. **Order the commits so the failing repro lands before the fix** (where `project.md` lets you
   commit; otherwise leave the two changes separable and say so) in history. See **tdd**
   (`skills/tdd.md`) for the failing-test-first cadence when the bug has a cheap local test path.
   Skip it when the test would be expensive, integration-heavy or unclear. This is the canonical
   case of **Sequence Work into Verifiable Units** (`principles/sequence-verifiable-units.md`): the
   failing test first and the fix on top.
6. **Stop, or open the PR on the person's word.** Pushing and opening a PR wait for the person's
   word for this task; with it, run **Opening a PR** (`playbooks/opening-a-pr.md`). Without it, stop
   with the branch named.

**Reply:** what was broken, the root cause, the fix, and how you verified it. Paste the failing and
then passing repro output verbatim.

Source: adapted from pstack skills/poteto-mode/playbooks/bug-fix.md, MIT; changed for jstack.
