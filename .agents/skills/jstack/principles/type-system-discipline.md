# Type system discipline

Apply when designing types, reviewing a function signature, or writing code in any statically
typed language. Make illegal states unrepresentable, brand semantic primitives, parse external data
at boundaries, exhaust variants, and derive types from authoritative schemas.

## The rule

Make the compiler reject impossible states, mismatched primitives and unhandled variants.

- **Make illegal states unrepresentable.** Model variants as a discriminated union, not a bag of
  optional fields and booleans that can contradict each other.
- **Brand semantic primitives.** If two arguments share a primitive type but mean different things
  (a user id and a board id, millimetres and pixels), give each its own type. Validate once at
  creation.
- **External data is untyped until parsed.** JSON, RPC payloads, CLI args, config, environment
  variables, database rows, a tool's output and a provider's response go through a parse function
  at the boundary that returns the typed model (**Boundary Discipline**,
  `principles/boundary-discipline.md`).
- **Exhaust variants.** Every switch over a union handles every case, and adding a variant is a
  compile error until each switch handles it.
- **Derive types from authoritative schemas.** When a schema file owns a shape (a protocol package,
  a migration, an OpenAPI or proto file, a runtime schema), derive the type from it instead of
  hand-rolling a parallel one.

## A value not known is absent

A value that was not measured, not loaded or not supplied is absent in the type: `undefined`,
`None`, `null`, an explicit `unknown` variant. It is never a default that looks real: no `0` for an
unmeasured temperature, no empty string for a missing name, no placeholder number shown as if it
were read. The reader of the type, and the person at the screen, can tell "nothing" from "zero".
**Grade Every Number** (`principles/grade-every-number.md`) carries the same rule to numbers on
screen.

For TypeScript syntax, see **typescript-best-practices** (`skills/typescript-best-practices/README.md`).

Source: adapted from pstack skills/principle-type-system-discipline, MIT, with jstack 1.0's rule on absent values; changed for jstack.
