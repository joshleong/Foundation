# Cleanup

Use this when the person asks to clean up, tidy, simplify or de-slop an area: an inventory of what
costs a reader, worked down from the cheapest and safest row. You own the contract. The structure
changes; the behaviour does not. A bug or a missing feature found on the way is written down where
`project.md` says (or fixed under **Bug fix**, `playbooks/bug-fix.md`, in its own commit) and split
out; the cleanup lands first, against the pinned behaviour. Never mix a behaviour change into a
cleanup commit.

How it differs from **Refactoring** (`playbooks/refactoring.md`): a cleanup sweeps one area for
dead weight and drift from an inventory, while a refactoring moves one piece of code to one named
target shape.

1. **Fence the scope.** What the person named, otherwise the files the current diff touches. One
   area a run: one package, one app folder, one module and its routes, one panel. Two areas are two
   runs, and never the whole repository in one pass. Say the fence before starting. Nothing outside
   it changes, however tempting. Security and safety boundaries (`project.md`, "Rules that bind")
   are outside every fence unless the person named them; a guard on one of those paths (privacy,
   permission, isolation, encryption, migrations) is never "a state that cannot happen".
   Read-only reference checkouts and files another session has modified are outside every fence:
   check `git status` and leave dirty files you did not change alone. When the primary checkout
   holds active uncommitted work from another session, create a clean worktree branched from
   `origin/main` rather than mixing a structural cleanup into a dirty tree.
2. **Build the lever for the inventory** (**Build the Lever**, `principles/build-the-lever.md`).
   Write or reuse a script that lists the candidates, so a reviewer can rerun it: unused exports and
   files (an import graph from a search or the compiler's API), duplicate shapes (types and schemas
   defined outside the layer that owns them), raw values the project's tokens should hold, CSS
   cascade debt (global stylesheet count, global selector collisions, unresolved `var(--*)` tokens,
   raw colours hidden in non-token custom properties, `!important` and `backdrop-filter` counts),
   stubs that do not say they are stubs, one-caller wrappers, files over about 600 lines, loose
   types without a reason (`any`), logic in a layer `project.md` says should stay thin. A lever
   worth keeping goes where the project keeps its tools, with a line in that folder's index; a
   one-off stays in the scratchpad.
3. **Rank the inventory.** Each row: what, where, why it costs reader load, the risk, and the pin
   that will hold it. Order: dead code first (cheapest, safest), then duplicates, then reshapes.
   Drop rows whose payoff is taste only.
4. **Pin the behaviour.** For each slice, find the tests, snapshots and golden files that cover
   it. For duplicate paths, drive each entry to the same object before merging their handlers.
   Check identity, selection and saved state again from each entry after the move.
   Where there are no tests, write a characterization test (or capture the picture at every width
   and theme the project names, or save the command's or route's output) before moving any code.
   Type checks and lint are not a pin. A snapshot is never rewritten to make the cleanup pass.
   Deleting code that nothing references needs only the reference proof: the search that shows zero
   callers, including strings, dynamic `import()` calls, native command names, test ids and callers
   in other languages.
5. **Name what the code is missing.** The structure that would remove branches or invalid states:
   a type, a discriminated union, a table or registry, a reducer, a state machine, one owner for a
   piece of state, a hook or module that a 2,000-line component is hiding. Plain local code that
   already reads clearly stays.
6. **Subtract.** In this order, each its own small step (one commit per kind of subtraction) with
   the pin green:
   - dead code, unused exports, unused styles, stale references, orphaned docs and leftover built
     files;
   - local copies of a type or schema that a shared layer owns, folded into that layer;
   - one-caller wrappers and pass-through layers;
   - repeated decisions and copied helpers, collapsed to one source of truth (a value that belongs
     in the project's tokens, a shape that belongs in its schema);
   - validators and guards for states that cannot happen inside the boundary. A check that an
     invariant needs is never one of these;
   - loose types without a reason, and per-frame state held where the project's motion layer should
     drive it;
   - stubs that pretend to be final: deleted, or labelled as stubs;
   - comments that say what the code already says. A comment that says why stays.
7. **Reshape, if still worth it,** and only what the inventory earned. Move toward the named
   structure in small behaviour-preserving steps: logic out of a component or a native command into
   a tested module, a branch ladder into a table. An API that changes has every caller moved and the
   old one deleted in the same step (**Migrate Callers Then Delete Legacy APIs**,
   `principles/migrate-callers-then-delete-legacy-apis.md`); no shims. Check every rename against
   the files, strings, test ids, style classes, routes, tool names, native command names and docs,
   not just the compiler. A persisted name (a stored record, a key, a column, a saved field) is not
   renamed in a cleanup.
8. **Prove nothing changed.** The pin passes with no snapshot rewritten, and so do the invariant
   tests for the area. For a larger move, compare before and after on the real artifact: the same
   command or route output, the same picture at every width and theme, the same stored JSON, the
   same exported file byte for byte, and for a web change the same or a smaller first download.
   Save the before and after captures where `project.md` keeps evidence.
9. **Keep only what lowers reader load** (**Minimize Reader Load**,
   `principles/minimize-reader-load.md`). Count what a reader must hold in mind before and after
   (layers, hidden state, mutable scope, props passed through, lines), and report the line delta
   (`git diff --shortstat <base>...`). A step that does not lower it is reverted, even if it
   compiles and passes.
10. **Order the commits:** subtraction, then reshape, then follow-on cleanup, each green alone.
    One log entry for the pass where the project keeps a log, with the line counts and the pin.
    Pushing and opening a PR wait for the person's word; with it, run **Opening a PR**
    (`playbooks/opening-a-pr.md`).

**Reply:** the fence, the lever and its inventory (counts), what was removed and reshaped, the pin
and the equivalence proof with the evidence, the reader-load change with its counts and the line
delta, what was reverted, the bugs or features split out (with their tracker ids), and what is left
for the next run. No new behaviour.

Source: adapted from pstack skills/poteto-mode/playbooks/refactoring.md, MIT, through jstack 1.0 and the Foundation, Control, Vision, Creation, HomeForm and MetalForm copies; changed for jstack.
