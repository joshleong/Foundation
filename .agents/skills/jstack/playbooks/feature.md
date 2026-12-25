# Feature

Use this when behaviour a person can see is added or changed: a plan card, a backlog item, a new
command, route, panel or tool. You own the design. Plan it, have it built, review it, prove it.
Delegate the implementation and stay in the lead when it is more than a handful of edits. Behaviour that stays the same while the code
changes is **Cleanup** (`playbooks/cleanup.md`) or **Refactoring** (`playbooks/refactoring.md`);
behaviour that is wrong is **Bug fix** (`playbooks/bug-fix.md`).

1. **Trace the subsystem.** Read the code the feature passes through, end to end: where its shape
   lives, where it is measured or served, where it is drawn, and the area's document
   (`project.md`, "Layers" and "Read first"). Read the plan card or backlog item if the feature is
   one, including how it says it will be proven. A new request in a tracker that gives items an id
   gets its id there first. When joining tools or views, use `skills/workflow.md` to find the
   first broken handoff. Trace the actual result into its next use before adding controls.
2. **Check the rules it touches.** List the rules and invariants the feature crosses
   (`project.md`, "Rules that bind"): a person's press, a delete, a private record, a sealed key,
   a network boundary, an agent's run, a paid call. Each one becomes a constraint in the design and
   a negative test, not a later fix. A new model, tool or library that enters the build gets its
   licence read and named where the project keeps notices.
   When the feature is "make this as good as the real thing" (a table as good as a spreadsheet, an
   editor as good as a code editor), list what the real thing does and build the list, not a sample
   of it. A known open-source library may supply the tedious part: read its licence, and name it in
   the commit and beside the code.
3. **Sketch two shapes, pick one.** Name the data shape first, then types, signatures and module
   boundaries, before any logic. Where the shape crosses a function boundary, run **architect**
   (`skills/architect.md`) for it. Pick the shape where each piece of state has one owner, each task
   has one way to do it, and callers need to know least. Prefer extending an existing shape (a kind
   the project already has, a section, a route, a registry entry) to adding a parallel one. Give the
   shape the structure it needs (**Model the Domain**, `principles/model-the-domain.md`): a state
   machine over loose booleans, a table or registry over a branch ladder, a typed model over
   repeated shape assumptions. Where the spec is ambiguous, take the choice that keeps the person's
   data safest and costly actions most explicit, and write it where the project keeps decisions.
   For anything drawn, do steps 1 to 5 of **Design** (`playbooks/design.md`) here: the inventory,
   the one idea, the taste, what is there, and the component it extends.
4. **Say how it will be proven, before building.** The check, the command, the picture or the
   measurement that will show it works, on the surface a person uses. If nothing can see the
   feature yet, the first unit is the instrument: a sample scene, a specimen page, a fixture.
5. **Subtract first.** Remove what the feature makes dead or redundant before adding to it
   (**Subtract Before You Add**, `principles/subtract-before-you-add.md`).
6. **Plan the throughput,** as four task-list items. A dimension that does not apply (one file, no
   fan-out) keeps its item with `n/a: <reason>` rather than being dropped.
   - **Blocking first steps.** The shape and anything every slice needs. Gates run before fan-out.
   - **Independent slices.** Disjoint files, services or layers, built in parallel.
   - **Shared state.** Files or keys two slices would write, generated files included. Default to
     splitting the target (**Separate Before Serializing Shared State**,
     `principles/separate-before-serializing-shared-state.md`). Serialize only for a real
     invariant.
   - **Smallest safe split.** If one builder is best, say why.
7. **Drawn parts on the specimen first.** A new primitive, panel or card is built and shown where
   the project shows its components alone (`project.md`, "Design"), at every width and theme, and
   only then used in a screen. Run **Design** for it. Geometry, physical studies, simulations and
   rendering use the matching path in **Model** (`playbooks/model.md`).
8. **Delegate the code with a full brief.** When the work is more than a handful of edits, a jstack
   worker writes it, on the model `harness.md` gives the feature role, with the reasoning level the
   job needs. The brief names the files, the data shape and the structure that organizes it (chosen
   by you, before the worker writes logic), the behaviour to hold, the rules it crosses and the
   success criteria. Keep the design and the review in the lead.
   - When the implementation admits more than one valid shape (error handling, an abstraction
     layer, test structure), delegate through **arena** (`skills/arena.md`) instead, so the runners
     surface the alternatives and the cross-judge guards the pick. This is mandatory: there is no
     skip-with-reason escape, and **Laziness Protocol** (`principles/laziness-protocol.md`) does not
     override it, because the gain is the separation of review, not lines saved. A worker that may
     not spawn agents meets this by owning the diff directly with the same separation of review.
   - No "standing by" reply that waits on a nested agent.
   - Edits are surgical. A file derived from an upstream source is re-grounded against that source,
     not edited from memory.
   - An improvement to a shared primitive is ported to every consumer, and each is verified.
9. **Build in verifiable units** (**Sequence Work into Verifiable Units**,
   `principles/sequence-verifiable-units.md`). Each unit is built, gated and committed before the
   next starts. Commit each green unit on your own branch as you go.
10. **Prove it on the matching surface.** The check from step 4, run and read, driven the way
    `project.md` says to drive the app. Real input wherever one exists: the person's own file, the
    pinned engine, the machine's own numbers. A wrong surface or an "inconclusive" result is not a
    pass: say so. Anything drawn goes through the look steps of **Design**. A value that two places
    compute (the client and the server, the preview and the export) is checked to be the same value
    from both. A stand-in is labelled a stand-in, on screen as well as in the reply. Then use it as
    a person would, the whole job from start to end, and take close-ups of every state it can be in.
    Save the evidence where `project.md` says.
11. **Document it.** The commands, routes and scenes in the project's documents, its log or
    tracker, its card's column, and its evidence, in the same change.
12. **Stress a contested design.** If two shapes were close, run **interrogate**
    (`skills/interrogate.md`) or try to break the chosen one with a run (a failing test, a repro)
    before calling it done. Only findings proven by a run count.
13. **Order the commits.** Rebase into small, ordered commits, each green alone: subtraction, then
    the feature, then follow-on cleanup. Stack follow-ups as their own commits or branches.
14. **Stop, or open the PR on the person's word.** Pushing, opening a PR and merging wait for the
    person's word for this task. Without it, stop with the branch named and say what it takes to
    see the work. With it, run **Opening a PR** (`playbooks/opening-a-pr.md`), or merge as the
    person asked (by fast-forward where `project.md` says so) and push no further than the word
    covers. Say what was not checked.

Code-coupled work (one feature, one migration) goes to a single owner with the throughput plan
inline. That owner fans out internally after the blocking phase. Fan-out at the lead's level is for
slices that produce independent artifacts: audits, investigations across subsystems, competing
experiments. Rewrite the throughput plan at each phase boundary. Spawn a fresh owner rather than
chaining interrupts to one.

**Reply:** what was built, what was chosen and why (a table for real design alternatives), the
throughput plan, the gates and their output, which surface it was proven on and where the evidence
is, open decisions (as proposals where the project keeps them).

Source: adapted from pstack skills/poteto-mode/playbooks/feature.md, MIT, merged with jstack 1.0 and the Foundation, Control, Vision, Creation and MetalForm copies; changed for jstack.
