# Mechanics: anything that moves

A mechanism is a model whose placed parts carry joints, plus its entry in the project's catalogue
(what it is, its joints, its drives, the relation that governs it, its numbers), plus, where a plan
moves it, that plan's frames. The geometry kernel answers one question: at this pose, are two parts
in one place?

Each rule says where it came from, so it can be judged when it does not fit.

## Three checks, and which one a change needs

| Check | What it proves | When |
|---|---|---|
| The catalogue | every joint a mechanism names exists with limits; every drive and every plan's frames stay inside those limits; every number resolves | a mechanism, a drive or a plan added or changed |
| A plan's sweep | a plan played frame by frame, a second or half a second a step: nothing in anything's place, except the pairs it exempts with a reason | a plan's keys, a scene, anything the plan carries |
| The control sweep | every driver and free joint, as a 0…1 parameter, through its whole range with the others at rest; then the pairs of controls whose swept boxes meet; then seeded random poses; declared loops closed | a joint, a limit, a driver, a part near something that moves |

The first asks whether a joint goes past its stop. The second asks whether the plan as written puts
parts in each other's place. The third asks what the machine can do that no plan has asked of it
yet: a door swung all the way, a coupler drawn right back, two controls at their ends together.
`project.md`, "Model", names the commands.

## Rules

**Every control is one parameter from 0 to 1.** A value outside is held at the limit, never
extrapolated. A consumer (a slider, a film, a plan, another app) needs nothing but a control's key
and a number.

**Make clipping impossible by construction, then check anyway.** Two parts on one hinge each sit
in their own slab along the hinge's axis, coaxial with the pin, with a named running gap between
them. A lid ends in a barrel on its own axis so it stays in its half-space at every angle. A
clevis, tongue and pin is the same idea. If a sweep finds two parts of one joint meeting, the
layout is wrong, not the limit. (AnyMachine's 24-joint spider had no overlaps with nothing tuned.)

**Limits come from the mechanism, not from its two ends.** Read a driven joint's range off the
linkage at every value of its drive, with a stated margin. A strut swings a little past its open
angle on the way; limits typed from open and folded miss that. Let the script pick what a person
would fudge, and fail the build when a rod could leave its cylinder.

**A loop is declared and held.** Where two parts meet on a pin that the tree of instances cannot
express, declare the loop. The sweep holds it closed, to a hundredth of a millimetre, through every
driver.

**One joint at a time is not enough.** Per-joint limits cannot rule out two chains meeting. Grid
every pair of controls whose swept boxes meet, then try seeded random poses. These inform; they do
not gate. A pair that only meets together is a coupling: either one control is only valid in the
other's state, or the two are one drive.

**A control only valid in another's state says so.** Name the control, the state it requires and
why: a pack slides only with its plunger pressed, a rotor turns only with its arm out. The sweep
checks the required state itself first (a state that clashes is a failure, not an excuse). A
requirement is not a blanket: keep a test that the finding it answers is still there without it,
and do not use one where the geometry is wrong.

**A control at rest sets nothing.** Where two controls drive one joint, a pose sets only the
controls away from rest, so a control at rest never undoes what a moving one does.

**Sample finely, and evenly.** A clash can live in a twentieth of a control's range or in a few
seconds of a plan. A sweep at nine steps passed a coupling that one at twenty-one caught. Moments
chosen by hand fall between the meetings. The default here is 21 steps.

**An excuse names its reason and is as narrow as it can be.** A cable drawn rigid at its made-up
length may pass through the socket drawn back along it: that is an excuse with a why. "It is close
enough" is not.

**Contact is modelled, not pinned.** A round foot rolls; a flat pad is pinned; a wheel rolls about
one axis. Where something bears on the ground or on another part while it moves, say which, and
measure slip at the point of contact.

**Flexible things are not hinges.** A hose, a cable, a strap or a seal needs its own treatment (a
path of fixed length, a bend radius, slack). Until the engine has one, a flexible part is drawn at
its made-up shape and excused where it must be, never swept as if it were rigid.

**A missing input is blocked, never passed.**

**A pinned finding is re-pinned with its reason.** When a fix removes something a test had pinned,
the pin fails. Re-pin it and say why, as a ledger's regression anchors are.

**Generations are a cost.** A design that reaches its fourth generation gets a written statement
of what each earlier one failed at before a fifth begins. Most late clashes come from a sweep that
was skipped, not from a design that needed replacing.
