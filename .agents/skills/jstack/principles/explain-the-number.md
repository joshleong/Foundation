# Explain the number

Apply before you measure, and before you trust, report or act on a number you measured: a speedup,
a regression, a throughput, a latency, a frame time, an eval result. Find what limits it, and rule
out that it measured something other than the work you think.

## The rule

- **Write the decision before you run.** Name the result that would change it, and the noise floor.
  Stop when the run-to-run spread is larger than the effect.
- **Ask "why not double?"** Name the resource or code path that bounds the result, from a profile or
  counters taken during a run. A guess from reading the code is not a limiter.
- **List what else the number could be measuring** (errors, skipped or cached work, code that never
  ran, an untuned side, noise, a piece too small to matter) and rule out each one with evidence.
- **Keep the run count, the spread and the limiter with the number.**

## Change the state, check the result changed

A clean result measured the state it was shown. Before trusting a pass, a zero or an unchanged
number, change the input in a way that should move it and check that it moves: break the thing the
check guards and see the check fail; add load and see the latency rise; remove the fix and see the
bug come back. A number that does not move when its cause moves was not measuring that cause.

## Where it goes next

For a performance number, run **benchmark-checklist** (`skills/benchmark-checklist.md`). For an
eval result, ask whether every run did the task, whether the gap holds across trials and models,
and whether the scenario matters. For a number shown to a person, say what kind of number it is
(**Grade Every Number**, `principles/grade-every-number.md`).

Source: adapted from pstack skills/principle-explain-the-number, MIT, with jstack 1.0's rule on changing the state; changed for jstack.
