# Make operations idempotent

Apply when designing commands, lifecycle steps, migrations, writes over a network, or processing
loops that run amid crashes, restarts and retries. Converge to the same end state regardless of
partial prior runs.

## The rule

Design every state-changing operation to converge to the correct state however many times it runs
and wherever the previous run stopped.

Derive each step from the state that exists, not from what the previous run meant to do. Read the
current state, compare it to the goal, and apply only the difference.

Anything a run leaves behind (a lock, a temporary file, a half-written record, a claimed job) must
be recognizable as stale by the next run, by evidence that holds wherever the previous run could
have stopped. Write to a temporary path and rename it into place.

## The test

What happens if this runs twice? What if the previous run crashed at every possible point? If the
answer depends on what was left behind, add a reconciliation step.

## Common forms

- **A write over a network** carries a request id the server remembers, so a retry after a lost
  reply does not write twice. Where `project.md` lists request-id idempotency as an invariant, every
  new write route or tool carries it.
- **A setup script** checks for each thing before it creates it, and repairs a half-made one.
- **A file write** goes to a temporary path in the same folder and is renamed over the target.
- **A queue worker** claims a job with an expiry, so a crashed worker's claim lapses.
- **A log helper** writes the header only when the file is empty and appends with `>>`, never `>`,
  so a wrong guess about the file costs one stray line, not the rows (**show-me-your-work**,
  `skills/show-me-your-work/README.md`).

Related: **Build the Lever** (`principles/build-the-lever.md`): a tool that is safe to rerun is a
tool a reviewer will rerun.

Source: adapted from pstack skills/principle-make-operations-idempotent, MIT; changed for jstack.
