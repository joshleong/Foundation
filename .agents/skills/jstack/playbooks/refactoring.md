# Refactoring

Use this when one piece of code should take a different structure and keep its behaviour: an API
reshaped, a module split, a branch ladder turned into a table, a type made to forbid a bad state.
You own the contract. The structure changes. The behaviour does not. It is distinct from
**Feature** (`playbooks/feature.md`), which adds behaviour, and **Bug fix** (`playbooks/bug-fix.md`),
which corrects it.

How it differs from **Cleanup** (`playbooks/cleanup.md`): a refactoring moves one piece of code to
one named target shape, while a cleanup sweeps one area for dead weight and drift from an inventory.

If the work reveals a missing feature or a real bug, split it out and land the structural change
first, against the pinned contract. A redesign is allowed, but name it and route it to **Feature**.
Large or cross-cutting structural work belongs to **figure-it-out** (`skills/figure-it-out.md`).
This playbook is the focused-to-medium change.

1. **Pin the behaviour contract first.** Trace the affected subsystem to learn the contract, then
   write a characterization test, snapshot or equivalence harness that captures current behaviour
   before any structure moves. If the area has no coverage, write the pin before touching
   structure. Type check and lint are not a pin.
2. **Name the structure the code is missing** (**Model the Domain**,
   `principles/model-the-domain.md`). Boring code stays when the shape is already clear and local.
   The reshape must delete branches or invalid states, not add indirection.
3. **Name the target shape.** State what the module layout, types and call graph should be if they
   were built today (**Foundational Thinking**, `principles/foundational-thinking.md`; **Redesign
   from First Principles**, `principles/redesign-from-first-principles.md`). If the target crosses
   a function boundary, run **architect** (`skills/architect.md`) for the shape before the move.
4. **Subtract before you add.** Delete dead code, collapse one-caller wrappers, drop redundant
   validators and remove orphan references before introducing the new shape (**Subtract Before You
   Add**, `principles/subtract-before-you-add.md`). The smallest change that reaches the target
   shape ships (**Laziness Protocol**, `principles/laziness-protocol.md`). A speculative cleanup
   that "might help" is reverted.
5. **Move in small behaviour-preserving steps,** each keeping the pin green. For an API reshape,
   migrate every caller and delete the old API in the same wave (**Migrate Callers Then Delete
   Legacy APIs**, `principles/migrate-callers-then-delete-legacy-apis.md`). No compatibility
   shims, no parallel old and new paths. Stored data is the exception: a persisted format changes
   only by an additive, versioned migration. Spot-check every rename against the actual files.
   Renames silently miss usages in strings, prose, routes, tool names and back-references. Delegate
   the mechanical edits to a jstack worker on the model `harness.md` gives the refactoring role,
   with a specific scope: the file paths, the names being moved, and the behaviour to hold. Pick
   its reasoning level for the job (`harness.md`, "Models").
6. **Prove behaviour is unchanged on the real artifact,** not "it compiles" (**Prove It Works**,
   `principles/prove-it-works.md`). For a larger reshape, run an equivalence check: a script that
   diffs old and new outputs, a recorded baseline replayed against the new code, or a smoke run on
   the matching surface, driven the way `project.md` says to drive the app.
7. **Confirm the change is worth keeping.** The measure of success is reduced reader load
   (**Minimize Reader Load**, `principles/minimize-reader-load.md`). If the diff does not lower
   reader load somewhere, revert it.
8. **Order the commits.** Rebase into small ordered commits: a subtraction commit, then the
   reshape, then any follow-on cleanup. Shape them with **Sequence Work into Verifiable Units**
   (`principles/sequence-verifiable-units.md`), so each behaviour-preserving slice stays green
   before the next. Pushing and opening a PR wait for the person's word; with it, run **Opening a
   PR** (`playbooks/opening-a-pr.md`).

**Reply:** the structure that changed, the pin you held it against, the equivalence proof, the
reader-load change, what shipped and what was reverted. No new behaviour.

Source: adapted from pstack skills/poteto-mode/playbooks/refactoring.md, MIT; changed for jstack.
