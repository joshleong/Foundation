# Work the claim a second way

Apply when a test or check is meant to prove that a calculation, a conversion, a geometry or a
model is right. A test that repeats the code's own arithmetic proves nothing; check against
something the code did not compute.

## The rule

Prove a computed claim by a route that does not share the code's assumptions. Any of these will do,
and two are better than one:

- **An outside oracle.** A trusted library or reference tool computes the same thing: a geodesy
  library for coordinates, a solar model for irradiance, an IFC toolkit for a building model, a
  published table for a material property.
- **A hand calculation.** One case worked by hand, with the working written in the test, so a
  reader can follow it.
- **A conserved quantity.** Something that must not change: mass, energy, the sum of the parts,
  the count of items, the area before and after a cut.
- **Both ends of a range.** Every setting built at its minimum and its maximum, not only at the
  default. A clash or an overflow hides at the extremes.

## Why

A test whose expected value comes from the code under test passes whether the code is right or
wrong. A model checked only at its default settings is checked at one point of a space it will be
used across. In our projects, building every setting at both ends of its range found a duct running
through a column that the default case never showed.

## In practice

1. Name the claim in one sentence: "the projected point is within 1 mm of the survey point".
2. Pick the second route, and say why it is independent of the first.
3. Write the check so it fails when the claim is false. Break the code once and watch it fail
   (**Explain the Number**, `principles/explain-the-number.md`).
4. Keep the oracle's version pinned, so the check means the same thing next year.

Related: **Test Behaviour, Not Implementation** (`principles/test-behavior-not-implementation.md`),
**Prove It Works** (`principles/prove-it-works.md`).
