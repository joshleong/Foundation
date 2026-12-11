# Exhaust the design space

Apply when facing a novel interaction or an architectural decision with no precedent in the
codebase. Build two or three competing prototypes and compare them side by side before committing.

## The rule

When there is nothing in the codebase to copy and the choice will be hard to undo, do not build the
first idea that works. Build two or three that differ in kind, put them side by side, and choose
with evidence.

It also applies to product design decisions where the experience depends on feel, not logic: how a
drag settles, how dense a table reads, how a panel opens. Feel is judged by using the thing, not by
reading a description of it.

## How

1. Name the decision and what would make one option better than another: three to six gradeable
   criteria.
2. Make the options differ in kind, not in parameter. Two colour values of one layout are one
   option.
3. Build each as a throwaway (**Prototype**, `playbooks/prototype.md`). Code quality does not
   matter; the comparison does.
4. Put them side by side, on the real surface where the decision will live, and grade each against
   the criteria.
5. Pick one and say why. Fold in what the others did better, by hand.

For a code shape, **architect** (`skills/architect.md`) sketches two shapes; for a large or
contested decision, **arena** (`skills/arena.md`) runs several models on the same brief.

## When not to

- There is a precedent in the codebase. Follow it, or change it everywhere.
- The decision is reversible and cheap to change later.
- The shape is already concrete and the work is mechanical. A second arena over a settled design is
  over-engineering (**Laziness Protocol**, `principles/laziness-protocol.md`).

Source: adapted from pstack skills/principle-exhaust-the-design-space, MIT; changed for jstack.
