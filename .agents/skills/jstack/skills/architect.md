# Architect

Use before writing code that crosses a function boundary, for "architect this" or "design this",
and for any non-trivial work where jumping to code would lock in the wrong shape. Sketch the types,
signatures and module structure first, then stay in the loop while the implementation fills in.

## The rule

Before writing code, trace every system the change touches, then sketch two different shapes for it
(types, signatures, module boundaries) and pick the one where each piece of state has one owner,
each task has one way to do it, and callers need to know least. Redesign instead of patching if
workarounds repeat.

For a large or contested design, run **arena** (`skills/arena.md`) instead of sketching alone.

## Steps

1. **Trace.** Read every module the change touches, from the caller's side in: who calls it, what
   they pass, what they need back, what state is read and written, which boundary the data crosses.
   `project.md` names the layers and which one owns each kind of shape.
   For a handoff, follow one concrete record through both ends. Identify the key, revision,
   units or coordinate frame, who can write, and which changes invalidate derived work. Try a
   late result after a new edit. Where tools disagree, fix the contract at the owner.
2. **Start from the caller.** Write the call site you want first: the one line a caller writes and
   what it gets back. The shape serves that line.
3. **Sketch two shapes that differ in kind,** not in naming: for example, state held by the caller
   against state held by a store; one function with a discriminated union against two functions.
   Each sketch is types and signatures only, no bodies.
4. **Judge them:**
   - each piece of state has one owner (**Foundational Thinking**,
     `principles/foundational-thinking.md`);
   - each task has one way to do it (**Laziness Protocol**, `principles/laziness-protocol.md`);
   - callers need to know least (**Minimize Reader Load**, `principles/minimize-reader-load.md`);
   - illegal states cannot be written (**Type System Discipline**,
     `principles/type-system-discipline.md`);
   - external data is parsed once at the edge (**Boundary Discipline**,
     `principles/boundary-discipline.md`).
5. **Pick one and say why,** in a few lines the implementer and the reviewer will read.
6. **Stay in the loop.** While the implementation fills in, check each new function against the
   sketch. If the implementation needs a workaround the sketch did not predict, go back to the
   sketch, not forward with the workaround (**Redesign from First Principles**,
   `principles/redesign-from-first-principles.md`).

## When another skill calls it

**no-comments** (`skills/no-comments.md`) runs it once for a set of accepted findings that need a
reshape, and stops at the sketch; the caller implements. **figure-it-out**
(`skills/figure-it-out.md`) runs it for one-way-door decisions and skips it for mechanical work whose
shape is already concrete.

Source: adapted from pstack skills/architect, MIT; changed for jstack.
