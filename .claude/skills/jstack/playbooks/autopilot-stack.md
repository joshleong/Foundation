# Autopilot-stack

Use this when the person wants a queue built and proven but will merge it themselves ("build these
and have them ready for me", "stack them, don't merge"), or when their word covers pushing and
opening PRs but not merging. Run **Autopilot-full** (`playbooks/autopilot-full.md`), but do not
merge.

## The person's word

This playbook runs on the person's word for this queue that covers pushing each owner's branch and
opening its PR ("push them and open PRs", "have PRs up by morning"). Without that word, owners build
and prove on local branches in their worktrees, and the handoff is the list of branches with their
verdicts. `project.md` may be stricter.

1. **In place of step 5, stop at verified.** Stop when each PR is verified and green at its current
   head, then hand the PRs to the person. After the handoff, nobody pushes without the person's go.
   Every loop tick prompt names this file, so each tick sees the no-merge rule.
2. **Stack a PR only when it builds on another PR.** This is the one exception to step 3 of
   **Autopilot-full**. Base the PR on the other PR's branch in place of trunk, per **Opening a PR**
   (`playbooks/opening-a-pr.md`). In place of step 2's rebase onto trunk, each PR rebases onto its
   parent PR's branch, and the root of the stack rebases onto trunk. A new head on the lower PR
   restacks the PRs above it, and a PR whose `git patch-id` the restack leaves unchanged keeps its
   verdict.

**Reply:** each PR with its verdict, in place of what merged.

Source: adapted from pstack skills/poteto-mode/playbooks/autopilot-stack.md, MIT; changed for jstack.
