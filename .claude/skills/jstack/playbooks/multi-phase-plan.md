# Multi-phase plan

Use this when the change needs more than one PR or phase and the person wants the plan before any
build: a migration, a feature that spans layers, a rewrite in stages. You own the plan, not the
code. The plan is a checklist an owner runs box by box and the person audits from the evidence. The
plan is the deliverable. Do not implement.

1. **Skip the plan when the change is one or two files with an obvious approach.** Say so and stop.
2. **Settle open questions by prototype before you write,** per **Prototype**
   (`playbooks/prototype.md`). Ask the person only about a product or preference call that no run
   can settle.
3. **Write the plan file,** where `project.md` keeps plans (or as cards on the project's board, if
   that is where it plans). Open with what changes, the PR ids in landing order, and the dependency
   graph: which PRs are independent and branch from trunk, which wait for which, and the files each
   may touch. Then one section per PR. One PR is one change with its own evidence (**Sequence Work
   into Verifiable Units**, `principles/sequence-verifiable-units.md`). Each section has checkboxes
   for what it depends on, the files it edits, the one change it builds, the result you see, and its
   verification.
4. **Tests alone are not enough verification.** A PR is verified only when its unit, live and perf
   boxes are all checked. Each live box drives the real surface, the way `project.md` says to drive
   the app, with a concrete scenario and a pass predicate. The perf box names the metric, the probe,
   the trunk baseline measured first, and the number that fails. A PR that changes an interaction
   waits for the person's review before merge.
5. **Hand back the plan path and stop.** Execution starts on the person's explicit go. Writing the
   plan to a board that publishes outside the repository (a tracker mirrored to public issues, for
   example) is itself an outward step and waits for the person's word.

**Reply:** the plan path, the PR ids with their dependencies and the set gated on review, and what
stays unproven.

Source: adapted from pstack skills/poteto-mode/playbooks/multi-phase-plan.md, MIT; changed for jstack.
