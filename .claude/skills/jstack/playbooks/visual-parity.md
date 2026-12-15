# Visual parity

Use this when a surface must look exactly as it did, or exactly like another implementation: a
component moved to a new framework or primitive, a renderer swapped, a theme system replaced. You
own pixel-exact equivalence. The baseline is the spec, and you do not touch it. Equivalence is
verified by image diff, not by eye.

1. **Establish the baseline first, before any migration:** a visual regression harness that
   screenshots the current component across its states (and at every width and theme the project
   names), plus the target when matching two implementations. No baseline, no parity claim. It is a
   blocking prerequisite, not a follow-up.
2. **State and hold the anti-shortcut clauses:** no harness modifications, no baseline tampering, no
   component restructuring to make a diff pass. A baseline is a pin (`SKILL.md`, "A pin is not an
   output"). If the baseline looks wrong, stop and ask; do not edit it.
3. **Migrate one component at a time.** Parallelize across worktrees, one owner per component
   (**Separate Before Serializing Shared State**,
   `principles/separate-before-serializing-shared-state.md`; `harness.md`, "Worktrees"). Shared
   primitives migrate first, as a blocking phase.
4. **Verify each component against its baseline** by image diff on the matching surface, driven the
   way `project.md` says to drive the app. A nonzero diff is a fail. Investigate the pixel delta.
   Loop on each component until the diff is zero (`harness.md`, "Waiting and loops").
5. **Stop, or open the PRs on the person's word.** Order the commits per component or per safe
   batch. Pushing and opening a PR wait for the person's word for this task; with it, run **Opening
   a PR** (`playbooks/opening-a-pr.md`) per component or per safe batch.

**Reply:** the components migrated, the diff result for each, the baseline harness location, and
what is left.

Source: adapted from pstack skills/poteto-mode/playbooks/visual-parity.md, MIT; changed for jstack.
