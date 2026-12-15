# Foundational thinking

Apply before writing logic: when choosing core types and data structures, when sequencing scaffold
against feature work, and when asking what concurrent actors share. Get the data structures right
so the code downstream becomes obvious.

## The rule

Get the data shape right before writing logic. Define core types early, trace every access
pattern, and choose structures that match the dominant paths. DRY the structure, not every line:
two functions that look alike over a shared, correct shape are fine; two shapes that describe one
thing are not.

Before sharing state between actors (threads, processes, agents, sessions, a server and its
clients), ask what happens if another actor modifies it concurrently. If the answer is not
"nothing", isolate it. **Separate Before Serializing Shared State**
(`principles/separate-before-serializing-shared-state.md`) says how.

Scaffold first. Whatever helps every later phase (CI, tests, shared types, the verification
harness) goes first, after removing dead code. Keep commits small and single-purpose.

## In practice

1. Write the types or the schema before the first function body. Name each field and who writes it.
2. List the reads and writes the feature makes. A structure that makes the most frequent one a
   scan, a join across files or a cast is the wrong structure.
3. Decide where each piece of state lives and who owns it. One owner for each piece.
4. Order the work: delete what is dead, add the scaffold and the check, then the feature.

## Sequence and target

Foundational thinking governs the sequence of the work. **Experience First**
(`principles/experience-first.md`) governs the target. Foundations serve the experience; they are
not the goal.

Source: adapted from pstack skills/principle-foundational-thinking, MIT; changed for jstack.
