# Boundary discipline

Apply when wiring validation, error handling or framework adapters. Concentrate guards at system
boundaries (CLI, config, network, external APIs, files, other processes); trust internal types and
keep business logic in pure functions.

## The rule

Validate, narrow types and handle errors where data crosses a system boundary: CLI arguments,
config files, environment variables, external APIs, the network, a socket message, a file read, a
tool's output, a model provider's response, a message from another process or window. Inside,
trust the types: no re-validation and no redundant nil checks.

Parse raw data into domain types at the boundary, and keep transport and framework types out of
the public surface. Business logic lives in pure functions with no framework dependencies, in a
module with tests. The shell that calls them is thin.

## Two tests

- Is this data crossing a boundary right now? If not, the validation is redundant.
- Can this be a pure function the shell just calls? If yes, extract it.

## Privacy and permission are edges too

Who may read or write a thing, and what leaves the system, are decided at the edge where the
request comes in, from what the system knows (the session, the seat, the signature), never from
what the request claims about itself. Inside, the decision is trusted and not re-argued. Where a
platform layer (native code, the server, the operating system) is the one that can decide a
permission, the check stays there, and the layer above does not repeat or replace it.

## What it looks like

- One parse function per external shape, called once at the edge, returning a named domain type.
- An error at the edge becomes a domain error or a response; it does not travel inward as a
  transport exception.
- A guard deep inside the system on a value the boundary already parsed is deleted
  (**Subtract Before You Add**, `principles/subtract-before-you-add.md`).

Related: **Type System Discipline** (`principles/type-system-discipline.md`),
**typescript-best-practices** (`skills/typescript-best-practices/README.md`).

Source: adapted from pstack skills/principle-boundary-discipline, MIT, with jstack 1.0's rule on privacy edges; changed for jstack.
