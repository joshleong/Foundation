# Test behaviour, not implementation

Apply when you write, change or keep a test. Assert what the code's users can observe, so that the
test fails when that behaviour breaks and keeps passing when only the internals change.

## The rule

A test is a claim about what users of the code can observe through its interface: return values,
errors, state they can read back, and effects on outside systems. Private helpers, internal call
order and intermediate data are implementation.

Judge each test against two imagined edits:

- **Break the behaviour** (a wrong value, a skipped or doubled effect). If the test still passes, it
  proves nothing. The usual causes are a loose assertion, an expected value computed by the code
  under test, and an assertion on data the test built itself.
- **Change the internals** and keep every observable result. If the test fails, it is pinned to the
  implementation.

Keep a test that catches the first edit and survives the second. Rewrite or delete the rest.

## Writing one

- Drive the code through its public interface with a concrete input.
- Derive the expected value from the requirement, not from the code. A test that repeats the code's
  own arithmetic proves nothing; check against an outside source where one exists (**Work the Claim
  a Second Way**, `principles/work-the-claim-a-second-way.md`).
- What an external service receives is behaviour. A call to an internal helper is not.
- Pair "this never happens" with a case where it does happen, so the test can be seen to fail.
- Assert the error type that callers branch on, not the message.
- Do not mock what you can run. Mock only what cannot run locally.

## A pin is not an output

A test that pins a rule, a snapshot, a golden file or a ratchet's baseline is never edited or
regenerated to make a change pass. If it has to change, the behaviour changed: explain it in the
change, or revert the change. A test changed to match a wrong implementation is a deleted test with
a false name.

Related: **tdd** (`skills/tdd.md`), **Prove It Works** (`principles/prove-it-works.md`).

Source: adapted from pstack skills/principle-test-behavior-not-implementation, MIT, with jstack 1.0's "a pin is not an output"; changed for jstack.
