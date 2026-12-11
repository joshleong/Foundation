# Laziness protocol

Apply when refactoring, when sizing a diff, or when you are tempted to add an abstraction, a layer,
or a signal threaded through several functions. Bias toward deletion and the smallest change that
solves the problem.

## The rule

- **Consolidate decisions.** Do not repeat the same choice in several places. Put it behind one
  source of truth and pass the result as a simple flag. The choice is then made once and read
  everywhere, and changing it is a one-line edit.
- **Minimize the diff.** Make the smallest change that solves the problem. Fewer lines beat
  "elegant" boilerplate. A new helper, option, wrapper or layer has to remove more than it adds.
- **Prefer deletion.** When two shapes would both work, take the one that leaves less code behind.
  A simplification that holds the result is a win on its own.

## How to tell you skipped it

- The same `if` on the same condition appears in three files.
- A parameter is threaded through four functions so the fifth can read it.
- A new abstraction has one implementation and one caller.
- The diff is larger than the behaviour it changes.

## Where it bends

The **Prototype** playbook (`playbooks/prototype.md`) inverts this rule: speed over polish, and code quality does not matter
in a sketch that will be thrown away. When an arena or a review leaves two options tied, prefer the
cleaner boundary or the smaller API, per this rule.

Related: **Subtract Before You Add** (`principles/subtract-before-you-add.md`) sequences the
removal; **Minimize Reader Load** (`principles/minimize-reader-load.md`) measures what the reader
pays.

Source: adapted from pstack skills/principle-laziness-protocol and skills/poteto-mode, MIT; changed for jstack.
