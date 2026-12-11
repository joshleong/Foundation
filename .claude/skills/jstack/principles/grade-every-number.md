# Grade every number

Apply when a number is stored, computed or shown to a person: a dimension, a rating, a price, a
measured value, a figure in a document or on a screen. Say what kind of number it is, and never let
an unmeasured value pass for a measured one.

## The rule

Measured, published, derived, estimate and placeholder are different things. A number says which it
is, wherever the project keeps one.

| Grade | What it means | Where it comes from |
|---|---|---|
| **Measured** | Read from the real thing by an instrument or a run. | The instrument, with the date and method. |
| **Published** | Taken from a datasheet, a standard or a vendor. | The source, cited. |
| **Derived** | Computed from other graded numbers. | The formula and its inputs, computed, never typed. |
| **Estimate** | A reasoned guess. | Who made it and on what basis. |
| **Placeholder** | Stands in until a real value exists. | Nothing. It is shown as a placeholder. |

- **A derived number is computed from its sources, not typed.** If its inputs change, it changes.
- **The grade travels with the number,** into the ledger, the API, the readout and the caption. A
  screen that shows a number shows its grade where the project's design says it does.
- **What was not measured is absent.** Never a default that looks measured, a mock presented as
  working, or a placeholder shown as a value. An empty field reads as empty (**Type System
  Discipline**, `principles/type-system-discipline.md`).
- **A number has a unit.** A bare number in a document or on a screen is a question.

## Where it came from

The projects that kept a ledger of graded numbers, each with a unit, a grade and a source, and that
showed the grade on screen, could answer "where does this come from?" for every figure. A placeholder
number that looked real is the kind of slip a person stops trusting a product over.

Related: **One Source, Many Outputs** (`principles/one-source-many-outputs.md`), **Explain the
Number** (`principles/explain-the-number.md`).
