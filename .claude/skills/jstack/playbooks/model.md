# Model

Start with the decision the model serves. What must fit, move, deliver or be visible? Find the
existing design that comes closest and the condition where it falls short. Keep its revision for
comparison. Follow the parts of the job that change.

| Job | Run |
|---|---|
| Size a system, test a physical claim or drive a simulation | `model/simulation.md` |
| Improve a render, viewport, field overlay or film | `model/rendering.md` |
| Make or change geometry, from a part to a twin or a drawing | The geometry steps below |

When they meet, change one real input and follow it through the build, solve and view. Check that
the same revision, part and operating point reach the person who uses the result. A camera change
alone needs no new parts list. A solver change alone needs no detail pass.

## Geometry

The method is distilled from our own mechanism and figure work, which took its order from
AnyMachine (apekshik/anymachine, MIT) and its drawing craft from anatomy (wheresryan22/anatomy):
every control one parameter, every result checked by machine before anyone looks, and an object
made of many small precise parts. None of their code is here.

A model that passes its checks and reads as a block is not done. A model that reads as real and
clashes is not done either. This playbook holds both.

1. **Say what it is before any geometry.** Write the part list, the joint of every moving part
   (hinge, slider, shaft), how the thing carries its load, and what it is made of and by which
   process, as the header of the model and as its entry in the project's catalogue. Do not start
   the parts until the load path and the joint types are decided. For an assembly, name the mating
   faces, ports, fastener access and the path to remove a service part. Size the job (`model/detail.md`,
   "Sizes") and say the size; do not start the largest without asking.
2. **Bring the reference.** A photograph, a maker's outline drawing, the previous release, the
   person's sketch. Tag every dimension taken from it: *drawing*, *scaled* or *representative*. No
   reference means the first unit is finding one, or asking for one.
3. **Numbers first, graded.** Every dimension the model reads lives in the project's one place for
   numbers, with its grade (measured, published, derived, estimate, placeholder) and its source.
   A clearance is derived (the tallest thing in the gap plus a named margin), not typed. Convert
   units at the boundary and keep the unit in the name.
4. **Predict.** Before building, write the numbers the finished model should give: overall size,
   mass or volume, part count, the least gap you expect, the range of each joint. A build is
   checked against a prediction. Where fit matters, check the worst allowed stack of tolerances
   and the assembly path as well as the nominal final pose. Mark unknown tolerances as open.
5. **Build the parts, each a real piece.** One function a part, built round its own origin, placed
   from another part's interface. A part is something that would be a separate piece of material.
   Build in stages and measure each against the prediction: a cut or a hole that leaves the volume
   unchanged has missed.
6. **One description, every output.** The solid, the section, the drawing, the bill of materials,
   the figure and the readout all come from the one model, and a test holds them to each other. A
   drawing made beside the model instead of from it will drift, and has.
7. **Give it controls.** Every joint or drive is one parameter from 0 to 1; a value outside is
   held at the limit. A linkage's closed loop is solved in the model and exposed as one drive.
   Limits are read off the mechanism over its whole travel, never typed from its two ends
   (`model/mechanics.md`).
8. **Check it by machine.** In this order: the catalogue check (every joint named exists with
   limits), the control sweep (each control through its range at 21 steps or finer,
   then pairs, then seeded random poses), the plan's clash sweep where a plan moves it, and the
   project's review (interference, conservation, coordination rules). Read every line. Fix the
   model or fix the limit; do not widen an excuse to make a line go away. A missing input is
   blocked, never passed. Say what the checks do not cover.
9. **Look at it.** A build that passed proves nothing about how it reads. Render or capture it at
   the ends and the middle of each control, in each theme, at the size people see it and at
   4× on every junction and every bare face. Compare with the reference and write
   down what differs.
10. **Second pass: detail.** The first pass is reliably plainer than the reference: the right
    parts, too few, too regular. Work through `model/detail.md` (junctions, fasteners, edges,
    seams, material, small hardware) and `model/finish.md`. A hero model has at least
    80 parts that would each be a separate piece. Every added detail is a part with a
    job; none is decoration. Then run step 8 again: detail is where clashes hide.
11. **Record it.** The sweep's digest and the measurements beside the release; the model released
    by hash, never read from a working tree; before and after pictures in the evidence folder; the
    change, and anything a check found that you did not fix, in the project's tracker. A finding
    you fix that was pinned is re-pinned with the reason.
12. **Say where it falls short.** Every hand-over lists what differs from the reference, what was
    excused and why, and what was not checked ("not checked by an engineer" where that is true).

**Reply:** what the thing is and how it carries load; the numbers predicted and measured; the
checks and what each printed; the pictures at rest and in motion; what the second pass added; what
differs from the reference and what was not checked.
