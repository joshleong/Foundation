# Model the domain

Apply when writing stateful logic, or when code branches a lot or repeats a shape assumption across
files. Encode the domain in a structure (a state machine, a typed model, a table or registry, a
reducer, a boundary, the right collection) instead of scattered conditionals.

## The rule

Encode the domain in a data structure instead of scattering it across conditionals. The right
structure makes invalid states unrepresentable and deletes branches.

Reach for:

- a state machine instead of scattered booleans or phase checks;
- a typed model instead of loose parameters;
- a map, registry or discriminated union instead of branching spread across files;
- a reducer instead of ad hoc mutations;
- an index, queue or normalized collection where the access pattern calls for it.

Do not force it. Keep boring code when the shape is clear, local and unlikely to grow, and distrust
an abstraction that adds indirection without removing branches or invalid states.

## The sign that you skipped this

A feature that grows an if/else chain by one more branch, or a second boolean that must stay in
sync with the first.

## Where the logic lives

Domain logic lives as pure functions in a module with tests, not in a view component, a route
handler or a native command. The view and the handler call it. `project.md` names which package or
crate is the pure middle in this repository. **Boundary Discipline**
(`principles/boundary-discipline.md`) keeps the edges thin.

Related: **Type System Discipline** (`principles/type-system-discipline.md`), **One Source, Many
Outputs** (`principles/one-source-many-outputs.md`).

Source: adapted from pstack skills/principle-model-the-domain and skills/poteto-mode, MIT; changed for jstack.
