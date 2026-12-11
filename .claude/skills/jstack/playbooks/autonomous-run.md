# Autonomous run

Use this when the person wants work driven to a stated end without stopping ("don't stop", "run
until done", "be fully autonomous", "going to bed, keep going"). You own the exit condition. Define
done, then drive to it without stopping.

## The person's word

Keeping going is not a word to push, merge, release, delete data, message anyone or spend. Those
outward steps happen in the run only when the person's own words for this task name them ("going to
bed, land the stack", "push as you go"), and only as far as the words reach. Everything else waits
at the end of the run, ready, with what it takes listed in the reply. Reversible local work (edits,
commits on your own branch, tests, builds, prototypes, worktrees) proceeds without asking.
`project.md` may be stricter.

1. **State the exit condition as a checkable predicate** before the first iteration: tests green,
   the repro fixed, all N PRs merged, the pixel diff zero.
2. **Pick the wake mechanism** (`harness.md`, "Waiting and loops"). An event to watch (CI, a merge,
   a ref advancing, a file appearing) gets a watcher that wakes you on the event, with a long
   time-based heartbeat as a fallback. No event gets a fixed-interval heartbeat sized to when the
   result is worth checking again. Pick each worker's model and reasoning level for its job
   (`harness.md`, "Models").
3. **Each iteration makes the smallest change the evidence justifies,** verifies it against the
   predicate, commits if it advanced, and discards changes that did not help. A belt-and-braces
   change that "might help" is reverted, not left to ride. Sequence the work with **Sequence Work
   into Verifiable Units** (`principles/sequence-verifiable-units.md`), verifying each unit before
   the next instead of batching the checks at the end.
4. **Mid-run discoveries that serve the goal are yours.** Fix broken skills, related bugs, flaky
   verifiers, review noise, tooling failures, orphaned follow-ups and fixable drift yourself, under
   jstack. Put a fix outside the goal on its own branch and in its own commits, so it can land on
   its own. Do not park reversible work for the person, and do not ask them a question (**Never
   Block on the Human**, `principles/never-block-on-the-human.md`). Surface only what is outside
   the word you have (see above), a real product or preference call no experiment can settle, or a
   real dead end. Keep the predicate as the main drive, and return to it after each side fix.
5. **Checkpoint every iteration** with **show-me-your-work** (`skills/show-me-your-work/README.md`): a row
   for what changed and whether the predicate moved.
6. **Stop when the predicate is met.** A plateau is not a stop: keep going and pivot the approach
   to push past it. Surface a real dead end rather than spinning, and never relax the predicate to
   declare victory. A predicate that needs an outward step the person has not given ("all N PRs
   merged" with no word to merge) stops at the last step before it, with everything ready.

**Reply:** the exit condition, the iterations run, what landed, what was discarded, the final state
of the predicate, and what waits on the person's word.

Source: adapted from pstack skills/poteto-mode/playbooks/autonomous-run.md, MIT; changed for jstack.
