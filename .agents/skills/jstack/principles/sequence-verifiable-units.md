# Sequence work into verifiable units

Apply to multi-step work (sweeps, migrations, runs of similar edits) and to how you stack commits
and PRs. Break the work into small units that each end in a verifiable state, check each before
the next, and order delivery so the sequence proves itself to a reviewer.

## The rule

Order work as small units that each end in a state you can check, and do not advance until the
current one is green.

In a sweep, a migration or a run of similar edits, each unit is a bracket: known-good state, one
change, run the check, proceed. Run the per-unit check even when a tool does the edits. A codemod
that is right on nine files and wrong on the tenth is found at the tenth, not at the end.

Deliver in the order that proves the work:

- the failing test first, then the fix;
- the subtraction before the reshape;
- the baseline before the treatment;
- the scaffold and the check before the feature.

Each commit lands on its own and passes its gates on its own. No "WIP" or "checkpoint" commits:
a commit is a finished, checked unit.

## Why

A batch of twenty changes checked once at the end fails as one lump, and the failing unit has to be
found by bisecting. Twenty units checked one by one fail at the unit that broke. A reviewer reading
the commits in order sees each claim proven before the next one leans on it.

Related: **Outcome-Oriented Execution** (`principles/outcome-oriented-execution.md`) for planned
breakage between boundaries; **Write the Standard Before the Sweep**
(`principles/write-the-standard-before-the-sweep.md`) for application-wide passes.

Source: adapted from pstack skills/principle-sequence-verifiable-units, MIT; changed for jstack.
