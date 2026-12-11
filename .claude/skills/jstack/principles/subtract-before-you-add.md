# Subtract before you add

Apply when sequencing an addition, a refactor or a rewrite. Remove dead code, redundant validators
and stub references first, then build on the simpler base.

## The rule

When evolving a system, remove complexity first, then build. Default to subtraction.

Make simplification a continual investment. Leave the design slightly simpler, and more capable
behind the same or a smaller surface, than you found it.

- Sequence removal before construction. The deletion is its own commit and lands first, so the
  reviewer sees the base shrink before anything grows on it.
- Cut before you polish. Get to the minimum before investing in quality.
- Design for observed usage, not speculative edge cases.
- No speculative validators, parsers or guards beyond what the spec demands.
- Simplify prompts and documents too: remove redundant instructions and excessive templates.
- When a reference has no novel content, delete it rather than leaving a stub that points
  somewhere else.

## What to remove first

- Code nothing imports or calls. Search for it, then delete it.
- Wrappers with one caller and adapters with no second implementation.
- Flags that are always on or always off.
- Validators inside the system that repeat a check the boundary already made.
- Comments that narrate the code (**no-comments**, `skills/no-comments.md`).
- Stale references in docs, examples and the project's records.

## The test of a change

A change that does not lower what a reader must hold in mind, raise a score, or pass a check it
failed before is reverted. A cleanup that turns up a bug or a missing feature writes it down where
`project.md` says, splits it out, and lands the cleanup first.

Related: **Laziness Protocol** (`principles/laziness-protocol.md`), **Migrate Callers Then Delete
Legacy APIs** (`principles/migrate-callers-then-delete-legacy-apis.md`).

Source: adapted from pstack skills/principle-subtract-before-you-add, MIT; changed for jstack.
