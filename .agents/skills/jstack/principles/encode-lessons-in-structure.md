# Encode lessons in structure

Apply when you catch yourself writing the same instruction a second time, when you notice a
recurring correction, or when a defect got past an instrument that could have caught it. Encode the
rule as a lint, a type, a metadata flag, a runtime check, a test or a script instead of more text.

## The rule

An instruction written twice becomes structure: a test that fails without it, a type that cannot
express the wrong thing, a lint rule, a runtime check at the boundary, a script in the gate. Text is
read sometimes; a check runs every time.

If the lesson needs judgment and cannot be encoded, make the instruction more prominent and add an
example of the failure mode next to it.

**Corollary:** if the fix is structural, use only the structural fix. The instruction is the
symptom. Once the check exists, the prose that said the same thing is deleted.

## In the same change

- **A defect an instrument could have caught gets a check in that instrument, in the same change.**
  A bug the test suite missed gets the test. A visual fault the capture missed gets the capture. A
  security slip the scanner missed gets the scanner rule.
- **A rule learned goes into the project's rules or design document, or into this skill's source,**
  not into a memory note alone. A memory note helps one agent on one machine; a rule in the source
  reaches every session in every repository.
- **A count that should fall gets a baseline it may not rise above** (**Ratchet, Do Not Remind**,
  `principles/ratchet-do-not-remind.md`).

## The order of preference

From strongest to weakest: the architecture makes the mistake impossible; the type system rejects
it; a lint or CI check fails on it; a test fails on it; a runtime check catches it at the boundary;
a document says it, with an example. Use the strongest one that fits, and docs last.

## How to tell you skipped it

The same review comment on two changes. A rule in a rules file with no test in the repository that
fails when it is broken. A memory note that says "remember to".

Source: adapted from pstack skills/principle-encode-lessons-in-structure and skills/poteto-mode, MIT, with jstack 1.0's same-change rule; changed for jstack.
