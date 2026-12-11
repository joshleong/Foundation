# One source, many outputs

Apply when one thing is shown or used in more than one form: a drawing and a solid, a readout and
its caption, a type and its validator, a figure and the model it depicts, a document and the code
it describes. One description produces every view, and a test holds them together.

## The rule

A number, a shape, a drawing and a rule each live in one place. Everything else is derived from that
place and held to it by a test. Two descriptions of one thing drift apart, whoever writes them and
however careful they are.

- **Pick the source.** The one description that is closest to the truth and cheapest to change: the
  reference model, the schema, the spec, the measured ledger.
- **Derive every output from it.** The section drawing and the solid script come from the same
  reference model. The type is inferred from the runtime schema. The caption reads the number from
  the same ledger the readout does. The same spec always gives the same document.
- **Hold them with a test.** A test regenerates or reads each output and compares it with the
  source, and fails when they disagree. Without the test, the derivation is a habit, and habits
  drift.
- **Delete the hand-made copy.** A figure drawn by hand next to a model that can draw it is removed
  once the model draws it.

## Where it came from

In our projects, one reference model per machine produced both the section drawing and the solid,
held by one test, and that work stayed clean. Elsewhere, motor figures drawn by hand did not match
the CAD, and had to be removed. Every project here has paid for two descriptions of one thing once.

## How to tell you skipped it

- A constant typed in two files.
- An interface next to a schema that describes the same shape.
- A doc example that no test runs.
- A picture of the product that was drawn, not rendered from it.

Related: **Model the Domain** (`principles/model-the-domain.md`), **Type System Discipline**
(`principles/type-system-discipline.md`), **Grade Every Number** (`principles/grade-every-number.md`).
