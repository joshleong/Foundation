# TDD bug fix

Use only when the person explicitly asks for TDD, a failing test or a regression test, or when the
bug has an obvious, cheap local test target. Skip it when the test path is unclear, expensive,
integration-heavy, or not requested.

When fixing a bug with a clear, cheap test path, make the broken behaviour executable before changing
production code. The goal is a focused regression test that fails before the fix and passes after
it.

Do not force a test when it would be impractical. If the available test would need broad harness
setup, brittle mocks, slow end-to-end infrastructure, production-only state, vague reproduction
steps, or large unrelated fixture churn, skip adding a new test and use the closest useful
verification instead.

## Workflow

1. **Understand the bug.** Identify the intended behaviour, the current behaviour, the affected path,
   and the smallest observable reproduction.
2. **Choose the narrowest executable check.** Prefer the closest unit, component, integration or
   regression test already used for that code path. If no practical test path is obvious, do not
   create one from scratch just to satisfy the workflow.
3. **Write the failing test first.** Add the smallest focused test that would have caught the bug.
   The test encodes intended behaviour, not the current implementation (**Test Behaviour, Not
   Implementation**, `principles/test-behavior-not-implementation.md`).
4. **Run the new test before fixing.** Confirm it fails for the intended reason. If it passes, or
   fails for an unrelated reason, correct the test or the reproduction before editing the
   implementation.
5. **Fix the bug.** Make the smallest production change that gives the intended behaviour while
   keeping nearby contracts (**Fix Root Causes**, `principles/fix-root-causes.md`).
6. **Rerun the regression test.** Confirm it now passes, then run the gates `project.md` names for
   the area.

Deliver in that order: the failing test is its own commit, or visibly first in the change, so the
reviewer sees it fail before the fix (**Sequence Work into Verifiable Units**,
`principles/sequence-verifiable-units.md`).

## If a failing test is impractical

Use the closest executable regression check instead: a targeted script, a manual reproduction
command, driving the app the way `project.md` says, a snapshot comparison, a log assertion, or a
focused integration check.

Prefer no new test over a bad test. A bad test is one that mostly tests mocks, encodes current
implementation details, depends on timing or unrelated global state, needs expensive infrastructure
for a small fix, or would be deleted immediately after proving the fix.

## Guardrails

- Do not change tests merely to match a wrong implementation.
- Do not weaken existing assertions unless the expected behaviour has genuinely changed and the
  reason is clear and stated. A pinned test, snapshot or baseline is never edited to make a change
  pass.
- Keep the regression test focused on the bug. Avoid broad fixture churn or unrelated coverage
  expansion.
- If the bug is flaky, make the test deterministic where possible and document the signal being
  locked down.
- If the bug exposes a broader class of failures, first land the focused regression path, then
  consider sibling coverage.

## Final response

Report the evidence, not just the outcome:

- Name the failing-before test or executable check and the failure it produced.
- Name the passing-after run and any nearby validation performed.
- If failing-before evidence could not be demonstrated, state why and describe the closest
  regression check used instead.

Source: adapted from pstack skills/tdd, MIT; changed for jstack.
