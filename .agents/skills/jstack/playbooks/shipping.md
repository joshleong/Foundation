# Shipping

Use this when a stack of PRs (or one PR) is ready to land and the person has said to land it. You
own what lands. Verify each PR independently, land only the verified run from the root, then keep
your hands off the stack.

## The person's word

Every merge in this playbook waits for the person's word to land this work in this task ("land
it", "merge the stack", "ship #41 to #44", "going to bed, land the stack"). The word covers the PRs
it names, or the stack it names, and nothing outside it. Without the word, do steps 1 to 3, stop at
the verified run, and say what landing it would merge. Verifying, reading and reporting need no
word. A release, a deploy or anything `project.md` lists as a release (a push to a branch that cuts
an app update, for example) needs its own word, even inside a landing. `project.md` may be
stricter.

1. **Resolve the forge, then verify each PR independently before it lands.** `gh` is the default,
   or the forge CLI `project.md` names; record which. Never require Graphite (`gt`). One verifier
   per PR, a jstack worker in its own worktree (`harness.md`, "Worktrees"), runs the change the way
   a person would, driven the way `project.md` says to drive the app, parent against head, and gives
   `PASS`, `PASS+NOTES` or `FAIL` for that PR. The verdict goes in the reply and the trail, and on
   the PR as a comment when the person's word covers posting there. Only a verdict from an agent
   that did not write the code counts, because an author checks what it meant to build. Green CI
   and an approving bot review are not verdicts, because neither runs the change as a person
   would.
2. **Land only the contiguous verified run rooted at the bottom.** Walk up from the lowest unmerged
   PR and stop at the first one without `PASS` or `PASS+NOTES`. The PRs below it are the run, and
   the top one is the ceiling. A verified PR above an unverified one waits, because it cannot land
   without the code below it. One whose branch neither holds nor needs that code can move onto
   trunk and land on its own. It needs a fresh verdict first, because its old one ran with that
   code beneath it and trunk does not have it.
3. **Re-check that the verdicts still describe the code.** A verdict covers a patch, and a chain
   rebase moves every PR above it to a new SHA without failing any check. Compare `git patch-id` at
   the verdict SHA with the current head before trusting an older verdict. When the patches differ
   only in tests, docs or lint config, a lane's result stands if what it ran builds the same at both
   SHAs apart from noise. Noise is a difference that also shows up between two builds of the
   verdict SHA, or an embedded commit SHA. Report each kind of noise with its files, so a reader can
   check the call. The change itself still gets fresh checks and a review, because the old verdict
   never saw it. A lane with no build output, such as a dev server, cannot show this, so rerun it,
   and re-verify anything else that drifted.
4. **Land bottom-up, one PR at a time,** on the person's word. Always merge the run's lowest
   unmerged PR, with `gh pr merge <pr> --squash` (or the merge style `project.md` names). On GitHub
   a PR whose base is still its parent's branch merges into that branch, not trunk. Read the PR back
   for the result (`gh pr view <pr> --json state,mergedAt,baseRefName`), because a merge command can
   report success when a merge queue only queued the PR, and a requested auto-merge is not a merge.
   A landed PR reads merged with trunk as its base, not its parent's branch. Arm `--auto` only on a
   PR whose verdict covers its current head, because it lands whatever head is ready. After a merge
   lands, retarget the PR whose base was the merged branch to trunk (`gh pr edit <pr> --base
   <trunk>`), move its patch onto the merge result, and push with `--force-with-lease` (the landing
   word covers this force-push to the stack's own branch, and no other). The verdict covers the
   patch, not its commits, so step 3's patch-id rule decides whether the verdict survives. Merge it
   once its checks pass and its verdict survives.
5. **Leave the stack alone while it lands.** Step 4's move of the next PR is the only change to a
   branch or base, because a merge lands whatever its branch and base hold at that moment, verdict
   or not. Watch the run until the ceiling reads merged (`harness.md`, "Watching a PR": the queued
   stack watch, with the run's PR numbers bottom to top, the same list each time you restart it). A
   base that moves to trunk when its parent merges is expected, not damage to repair. If a merge
   stalls, find out why before you change anything.
6. **Stop at the ceiling.** Extending the run takes new verdicts, so it is a new pass through step
   1, and a new word if the first one named only these PRs.

**Reply:** the verified run and its ceiling, each PR's verdict and who produced it, what landed and
how you confirmed it, and what the next gap needs.

Source: adapted from pstack skills/poteto-mode/playbooks/shipping.md, MIT; changed for jstack.
