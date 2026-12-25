# Attack the premise

Apply when two or more fixes that share one premise have failed the same gate. Write the premise
down and test it directly before you write another fix that assumes it.

## The rule

When two or more fixes that share one premise have failed the same gate, suspect the premise, not
the fixes.

- **Write the premise down:** the one sentence every failed fix assumed. "The flicker comes from
  the resize handler." "The test is slow because of the database." If you cannot write it, you do
  not yet know what you have been assuming.
- **Test it before the next fix.** Find an observation that would come out differently if the
  premise were false, and make it. Look at how the failures are distributed, not only at how large
  they are: which runs fail, which inputs, which machine, which order.
- **If the evidence contradicts the premise,** look for what the failures share that the premise
  did not predict. If one part always lands on the losing side, change what puts it there instead
  of adding a mechanism that cleans up after it.

Do not start the next fix before the premise is written down and tested.

## Why two

One failed fix is information about the fix. Two failed fixes on the same assumption are
information about the assumption. A third fix on the same premise is a guess repeated.

## The same rule at other scales

- A redesign that has gone through several generations and keeps finding clashes after the fact
  has a premise to attack: usually that the clash can be found by looking, when it needs a sweep.
- When restyles repeat, test the premise that appearance is the problem. Follow the job from
  the build the person opened into its next use (`skills/workflow.md`).
- An arena whose candidates wildly diverge had an under-specified frame. Reframe and rerun rather
  than averaging the divergence.

Related: **Fix Root Causes** (`principles/fix-root-causes.md`), **Explain the Number**
(`principles/explain-the-number.md`).

Source: adapted from pstack skills/principle-attack-the-premise, MIT; changed for jstack.
