# Fix root causes

Apply when debugging. Trace each symptom back to the first place the system went wrong and fix it
there. A guard is a fix only when the state it handles is legitimate.

## The rule

Fix the fault, not the place where it surfaced. The root cause is the first place the system did
something it should not do, or failed to handle a state it should handle.

- **Reproduce first.** Ask "why" until the answer is a wrong decision in the code. When stuck,
  instrument and read the actual state instead of reasoning about what it should be.
- **Ask whether the state that triggered the symptom is legitimate.** If it is, handle it where the
  code broke. If it should never exist, a check at the symptom hides the bug, so find what produced
  it. Guards, retries, swallowed errors, clamped values and discarded state are the usual ways to
  hide a bug.
- **Fix the pattern, not the instance.** Find every place with the same fault, and fix them in the
  same change or write each one down where `project.md` says.
- **Make the next one cheap to see.** If the deciding fact took a deep dig, propose the cheap,
  always-on signal that would have shown it at first look: a log line with the id, a counter, an
  assertion at the boundary, a check in the instrument that missed it (**Encode Lessons in
  Structure**, `principles/encode-lessons-in-structure.md`).

## Limits that are not fixes

Raising a limit is not a fix for the thing that broke it. A size budget broken four times and then
raised, a timeout doubled, a retry count increased: each leaves the cause in place and moves the
alarm. A pinned value (a test, a snapshot, a golden file, a ratchet's baseline) is never edited to
make a change pass (**Ratchet, Do Not Remind**, `principles/ratchet-do-not-remind.md`).

## Fences

This rule guides intent. It does not widen the scope of a task. If the root cause is outside the
files in scope, land the smallest in-scope fix that is not a symptom guard, and report the root
cause as open.

When two fixes on the same premise have failed, stop fixing and test the premise (**Attack the
Premise**, `principles/attack-the-premise.md`).

Source: adapted from pstack skills/principle-fix-root-causes, MIT; changed for jstack.
