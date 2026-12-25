# Write the standard before the sweep

Apply when a change reaches across a whole application: a new look for every panel, a modern-web
pass over every route, a new error style, a rename of a concept everywhere. Write the rule and its
check first, then land the sweep as one pass whose proof is before and after.

## The rule

1. **Write the standard.** A short document that says what every surface or module will do once the
   sweep is done, with an example of right and wrong. It lives where `project.md` keeps rules or
   design decisions.
2. **Write its check.** A script or a ratchet that counts the places that break the standard
   (**Ratchet, Do Not Remind**, `principles/ratchet-do-not-remind.md`). Run it and keep the count.
3. **Capture the before.** The surfaces the sweep touches, on the instrument that will judge them
   (**Score Before and After**, `principles/score-before-and-after.md`).
4. **Sweep.** One unit at a time, each checked (**Sequence Work into Verifiable Units**,
   `principles/sequence-verifiable-units.md`), with a tool where the edit is mechanical (**Build the
   Lever**, `principles/build-the-lever.md`).
5. **Land it as one pass.** The proof is the before and after captures of every surface, and the
   check's count going to its target. Lower the baseline to the new count.

## Why

A sweep without a written standard is a series of local judgments, and they disagree: the first
surface and the fortieth end up following different rules, and the next person cannot tell which is
right. A standard without a check is forgotten by the next feature. In our projects, the pass that
wrote its standard and its ratchet first landed as one commit proven by before and after captures of
22 routes; the looks that changed without a written decision were restyled again and again.

## The same rule for a look

A look, a layout or a form changes only after its decision is written in the project's design
document. If the work keeps coming back, reproduce the stall and write down the decision and
the check that would have caught it (`skills/workflow.md`).
