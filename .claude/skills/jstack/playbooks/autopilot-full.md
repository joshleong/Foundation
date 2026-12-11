# Autopilot-full

Use this when the person hands over a queue of work to be built, proven and landed without them
("take these five cards to main", "going to bed, land the queue"). You own the verdicts, never the
PRs. One owner carries each PR from build to merge, and nothing merges until your swarm, which never
wrote the code, has proven the code that lands. If the person's word does not reach merging, run
**Autopilot-stack** (`playbooks/autopilot-stack.md`) instead.

A verdict covers one patch, and green CI covers one head. Step 4 runs a full swarm once, and again
only for a major change. The patch-id rule in **Shipping** (`playbooks/shipping.md`) can carry a
lane's result, and every new head needs its own green CI.

## The person's word

This playbook runs on the person's own word for this queue that covers pushing, opening PRs and
merging ("land the queue", "take these to main"). That word is the grant. It covers only the
queue's items, and only pushing each owner's own branch, opening its PR, the force-pushes this
playbook names to that branch, and merging what step 5 clears. It never covers a release or deploy
that `project.md` lists as its own step, deleting data, messaging anyone outside the PRs, anything
paid, or an approval the forge enforces. A request to state the plan is not a go. Without the word
reaching merges, stop at verified (**Autopilot-stack**). `project.md` may be stricter.

1. **The person's gates come first.** The grant covers only the queue's items, so items the person
   names as theirs, and PRs outside the queue, stop at merge-ready.
2. **Spawn one owner per PR, and keep its work where a replacement can find it.** Resolve the forge
   once for the program: `gh` is the default, or the forge CLI `project.md` names; record which.
   Never require Graphite (`gt`). Each owner is a jstack worker in its own worktree (`harness.md`,
   "Worktrees" and "Briefing a worker"), whose kickoff quotes the person's word. It builds, opens
   its PR per **Opening a PR** (`playbooks/opening-a-pr.md`), proves the change on the real
   artifact, babysits to green per **Babysit** (`playbooks/babysit.md`), and merges once steps 4
   and 5 clear it. Where **Babysit** says to report a rebase, the owner rebases its own branch and
   publishes it with `git push --force-with-lease`.

   Open the PR early, so CI and review bots run alongside the work. The code is ready only after
   the slop strip (the `simplify` skill, `harness.md`, "Tools") and the **no-comments**
   (`skills/no-comments.md`) pass, so the full swarm runs on finished code. Then rebase onto current
   trunk and report the code-ready head before self-proof, so verification runs on the base the
   patch lands on. Report every later head, and merge-ready once self-proof, CI and babysitting are
   done. Fix rounds stay on that base unless trunk conflicts, breaks CI, or lands a known concurrent
   change to the same files, because each rebase restarts CI. Run the gates `project.md` names for
   the touched paths on the committed head before the code-ready push, and before any later push
   that needs a verifier.

   Assume the session dies. Soon after starting, push and start a decision trail in the lead's
   trail folder per **show-me-your-work** (`skills/show-me-your-work/README.md`), then push each finished
   unit before you start the next. Whoever spawns a worker records its agent id, its worktree and
   branch, its state, and a stuck-after runtime from past runs of its kind in that trail, so the
   lead can probe it (`harness.md`, "Continuing a worker") if the parent dies. Force-push only your
   own branch, with `--force-with-lease` pinned to the SHA you last pushed or took over. On any
   push you did not make, stop and report to the lead.
3. **Run owners in parallel off trunk, never stacked,** so each PR lands on its own.
4. **Swarm-verify once.** A full swarm runs once, at the code-ready head. Another full swarm runs
   only for new behaviour, a redesign, or a large new diff. A rebase, a merge-conflict resolution
   or a minor fix gets a single verifier at the new head, and a wording-only change gets none. Fan
   out independent verifiers at the code-ready SHA per **swarm** (`skills/swarm.md`), each a jstack
   worker that did not write the code. They re-run the gates, prove the load-bearing behaviour live
   on the real surface, driven the way `project.md` says to drive the app, and audit the diff. The
   verdict is not clean without the live lane, or before you audit the merge-ready report's
   receipts, because no lane trusts a claim it has not checked.

   Block a PR only for a problem you can show: a failing run at the head, or a doc line the PR made
   wrong. A problem the PR's base already has, whether trunk or the PR below it in a stack, does not
   block unless the PR copies it or newly reaches it. Only a bug a person would hit, a failed gate
   or a wrong shipped doc blocks; everything else goes in a follow-up.
5. **The owner merges only what you verified, tested on the trunk it lands on.** Green CI alone
   never authorizes a merge. Once the swarm's lanes have started, merge prep rebases onto current
   trunk, reports the new head, and waits for green CI.

   Right before merging, fetch trunk and ask whether its changes can affect the patch, because
   rebasing for every trunk move never ends. Rebase and wait for CI when the code that would land
   was never tested: a conflict, a file both sides changed, or a change to which checks run for the
   PR. A lockfile both sides changed needs no rebase when a frozen install passes on the merge
   result and the packages the PR changes resolve there as on the head, because that install tests
   the lockfile that would land; a failing install means the rebase must repair it. When trunk
   changed a caller of the patch or something the patch depends on (code it calls, a dependency
   version), run the patch's checks on the merge result and merge on a pass. Otherwise merge. If
   trunk would force a third rebase past merge prep, hold and report to the lead, which sequences
   the colliding work.
6. **Run the lead's layer.** Anything that loosens a gate, such as a raised budget or an allowlist
   entry, needs a verifier's proof and then your fresh countersign, because the owner is the one
   who wants green. A countersign is never an approval the forge enforces: never give or bypass
   one, because no countersign covers it, and an approval a person must give stays the person's. A
   disabled or soft-failed check always comes out, because it stops guarding every case.

   On the person's go, arm an hourly audit loop (`harness.md`, "Waiting and loops") until no
   delegated work is left, because long runs drift and agents stall silently. Each tick re-reads
   this playbook from trunk and fixes drift, such as an unreported head or an unrecorded agent, by
   having its owner record it, because drift is a gap in the record, not a stall. It probes every
   agent, down to the leaf lanes, and judges each by its side effects (commits, pushes, trail rows,
   files), because status text and summaries can hide a stuck child. An agent is stuck when it
   errors, cannot start turns, or shows nothing new past its stuck-after runtime, and so is an owner
   that has neither pushed nor written a trail row by the first tick. One waiting on you or the
   person is not stuck, so answer it. Replace a stuck agent at once (stop it, then start a fresh
   one with the original brief, the trail and the branch), without waiting for its stop to land. A
   tick that changed something for the person ends by catching them up per **ketchup**
   (`skills/ketchup.md`), and one that changed nothing stays quiet.
7. **Stand down at once on the person's stop.** A hold reaches every owner as an order to write
   nothing. Each reports where it stands and keeps its brief until the person releases it.

**Reply:** catch the person up per **ketchup**, covering each PR's state and verdict, what merged,
the countersigns and why, the person's open gates and the parked follow-ups, with links to each PR
and the trails.

Source: adapted from pstack skills/poteto-mode/playbooks/autopilot-full.md, MIT; changed for jstack.
