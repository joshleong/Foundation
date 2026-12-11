# Ratchet, do not remind

Apply when a rule matters and is broken more than once, or when a count should fall over time: raw
colours outside the tokens, style exceptions, legacy controls, bundle size, slow tests, lint
suppressions. Give the rule a check that fails without it, and the count a baseline it may not rise
above.

## The rule

- **A rule that matters has a check that fails without it.** A reminder in a rules file is read
  sometimes; a failing check is read every time.
- **A count that should fall has a baseline it may not rise above.** A baseline file holds the
  current count. A check in the gate counts again and fails when the count goes up. When the count
  goes down, the baseline is lowered in the same change, so the gain cannot be spent later.
- **An instruction written twice becomes a test, a type or a ratchet,** in the change that writes it
  the second time.
- **A ratchet's baseline is never raised to make a change pass.** If the count must rise, that is a
  decision for the person, written down with the reason. A limit broken several times and then
  raised is the failure this rule exists to stop.

## How to build one

1. Write the counter: a script that counts the thing across the code and prints the number and the
   places. Run it, read the places, check that it counts what you think.
2. Write the baseline file with today's count.
3. Add the check to the gate `project.md` names: count again, compare with the baseline, fail on a
   rise, and print the new places.
4. Lower the baseline whenever the count falls.

## Where it came from

The projects that kept such counts brought style exceptions down to zero, and one cut its colour
allow-list from 19 to 12 in a single commit. The project that raised a size budget after four breaks
kept breaking it.

Related: **Encode Lessons in Structure** (`principles/encode-lessons-in-structure.md`) is the
general rule; this is its form for counts. **Write the Standard Before the Sweep**
(`principles/write-the-standard-before-the-sweep.md`) puts the ratchet first.
