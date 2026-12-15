# Outcome-oriented execution

Apply during planned rewrites and migrations with explicit phase boundaries. Converge on the target
architecture; do not preserve smooth intermediate states with throwaway compatibility code.

## The rule

Optimize for the intended, verifiable end state rather than preserving smooth intermediate states.

**Why:** keeping every intermediate step fully stable often creates temporary compatibility code
that becomes long-lived debt. Converge on the target architecture and prove correctness at
explicit verification boundaries.

**Core rule:**

- Prioritize end-state integrity over transitional stability.
- Intermediate breakage is acceptable when it is planned, scoped and reversible.

**Guardrails:**

- Use this for planned rewrites and migrations with explicit phase boundaries, not for an ad hoc
  change that happens to be large.
- Declare where temporary breakage is acceptable, before it happens: which package, which phase,
  which checks are expected to fail until when.
- Keep high-signal checks for the areas you are actively touching while migrating.
- Require full static and runtime verification at plan completion. The end state passes every gate
  `project.md` names, on the real artifact.

## What it does not license

- Breaking the main branch other people work from. Planned breakage lives on the branch or
  worktree of the migration.
- Breaking stored data. A persisted format changes only by an additive, versioned migration
  (**Migrate Callers Then Delete Legacy APIs**,
  `principles/migrate-callers-then-delete-legacy-apis.md`).
- Crossing a security or safety boundary on the way. Those hold through every phase.

Related: **Sequence Work into Verifiable Units** (`principles/sequence-verifiable-units.md`) sets
the boundaries; this rule says what may be broken between them.

Source: adapted from pstack skills/principle-outcome-oriented-execution, MIT; changed for jstack.
