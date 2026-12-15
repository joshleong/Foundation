# Minimize reader load

Apply when reviewing or shaping code that is hard to trace, and when a document has grown past what
a person reads. Count the layers between a question and its answer, and the hidden state a reader
must hold; collapse one-caller wrappers and shrink mutable scope.

## The rule

Reader load is the work a reader must do to understand code. It has two independent axes: layers
to trace between the question and the answer, and hidden or mutable state to hold in their head.
Guard both.

- **Collapse layers that only forward:** wrappers with one caller, adapters with no second
  implementation, pass-through methods. Inline them.
- **Shrink state scope:** returns over mutations, locals over fields, fields over module state,
  module state over globals. Derive instead of sync: a value that can be computed from another is
  computed, not stored and kept in step.
- **Name an invariant once at the boundary,** not in every consumer.

## The test

Can a new reader answer "where does X come from?" and "what can change X?" in under 30 seconds? If
not, cut layers or cut state.

## Documents too

The same load applies to what people read. A design document, a rules file, a board or a log that
has outgrown reading costs every session that opens it.

- A table row or a log entry is a few lines. When it needs more, it links to a section.
- A row or an entry that has grown past a paragraph is split or cut.
- Superseded text is removed, not stacked under "second pass" or "update".
- A column of a hundred cards, or a document of hundreds of kilobytes in a few hundred lines, is a
  sign that nobody reads it end to end any more.

Related: **Laziness Protocol** (`principles/laziness-protocol.md`), `writing.md`.

Source: adapted from pstack skills/principle-minimize-reader-load, MIT, with jstack 1.0's rule on documents; changed for jstack.
