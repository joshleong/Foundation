# Redesign from first principles

Apply when integrating a new requirement into an existing design. Redesign as if the requirement
had been a foundational assumption from day one, instead of bolting it on.

## The rule

When integrating a change, do not bolt it onto the existing design. Redesign as if the requirement
had been there from the start.

- Read all affected files and understand the current design before changing any of it.
- Ask: "if we were writing this from scratch with this new requirement, what would we build?"
- Propagate the change through every reference: types, docs, examples, tests, rationale sections,
  the project's design document.
- Think about the whole redesign, then deliver it incrementally, each step ending green
  (**Sequence Work into Verifiable Units**, `principles/sequence-verifiable-units.md`).

This is the method for keeping option value when a design has to absorb something new. A bolt-on
leaves the old assumption in place next to a special case, and the next requirement adds a second
special case.

## Where it shows up

- In an arena graft, a part taken from a losing candidate is folded in by hand so the result stays
  coherent under one mental model. Pasting it in mechanically is a bolt-on (**arena**,
  `skills/arena.md`).
- In a review fix, the fix that needs a new shape gets a sketch first (**architect**,
  `skills/architect.md`), not a guard at the call site.
- In **architect**, if workarounds repeat, redesign instead of patching.

## How to tell you skipped it

- A new flag whose only job is to switch the old behaviour off for the new case.
- Docs and examples that still describe the design before the change.
- A type with a field that is meaningful for one variant only.

This rule guides intent only. It never widens the fence a task was given: a redesign that reaches
outside the files in scope is proposed, not done.

Source: adapted from pstack skills/principle-redesign-from-first-principles, MIT; changed for jstack.
