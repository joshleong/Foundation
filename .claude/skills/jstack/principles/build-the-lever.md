# Build the lever

Apply to any non-trivial work, not only bulk work: edits, migrations, analyses, checks. Build the
tool that does it or proves it (a codemod, a script, a generator, or a skill your subagents follow)
instead of working by hand. The tool is the artifact a reviewer can rerun.

## The rule

When the work is not trivial, build the tool that does it (a codemod, a script, a generator, a
rerunnable check) instead of doing it by hand. The bar is triviality, not repetition. Skip the tool
only for a couple of obvious edits.

- **Do the first unit by hand,** then build the tool and prove it by rerunning it on that unit.
  Make it safe to rerun (**Make Operations Idempotent**,
  `principles/make-operations-idempotent.md`).
- **A deterministic tool beats fan-out.** If a script can do a step the same way every time, use
  the script, and save agents for the judgment calls. When you do fan out, write the recipe, the
  verification contract and the fences as one document the workers read and cannot edit.
- **Applying this produces a file.** No script, codemod, generator or worker brief in the diff
  means you did not apply it. Commit it when the work outlives the session.
- **Build the smallest script** that does or proves the job, never a framework.

When an agent keeps doing the same thing by hand, have it write the tool it wishes it had.

## Examples

- Renaming a symbol across 200 files: a codemod, run once on one file and checked, then on all.
- Checking that every route has a test: a script that lists routes and tests and prints the
  difference, kept so the check reruns after the next change.
- A visual sweep: a capture script that shoots every surface at every width and theme, run before
  and after on the same instrument (**Score Before and After**, `principles/score-before-and-after.md`).
- Many workers on similar slices: one brief file with the recipe and the gate, named in every
  worker's prompt (**swarm**, `skills/swarm.md`).

Source: adapted from pstack skills/principle-build-the-lever and docs/guide/08-principles.md, MIT; changed for jstack.
