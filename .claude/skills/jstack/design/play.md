# Weight, places and delight

Read this before giving anything weight, a place to go, or a moment of delight: a drag, a drop, a
stack, a trash, an archive, a reward for a finished run. The owner's first interfaces were physical:
a grid of cards you drag over a trash can, which opens into a galaxy the grid falls into, and which
you can open later to get things back. Leave room for that, and build it properly when you do. How
the motion itself is built is `motion/` (`motion/gestures.md` for a drag and a throw).

## Weight

- Things follow the hand with a little lag and lean into their motion; they settle with one small
  overshoot. Springs, not durations, for anything held. One shared set of spring presets.
- Pressing presses (a small scale down), lifting lifts (one shadow step, a small scale up).
- A stack looks like a stack: what is behind shows at the bottom and right, each thing drawn as
  itself at a small tilt of its own, never as blank edges. A thing dropped on a thing of its kind
  joins it as a stack; dropped beside it, it stays its own (`cards.md`, Stacks).
- Overlap is chosen, never an accident of layout. Things make room for each other unless the person
  set their container free-floating or unlocked the one thing; then it lies over the rest and they
  do not move for it (`sections.md`).
- Every act is answered. A press presses within a tenth of a second; a drop lands; a long action
  shows it has started before it shows it has finished.
- Sound, where the product has it, is quiet, short and off by default on shared screens.

## Places

- Everything that leaves goes **somewhere you can visit**: the trash is a place, the archive is a
  place, a held proposal has a tray. Removing is moving. "Deleted for good" is a separate,
  deliberate act inside that place.
- A place announces itself only when something it accepts is carried near: it grows, opens or
  lights, and says in two words what a drop will do.
- A drop lands: the thing travels the last distance into the place and the place reacts once.

## Delight

One per surface, and it has to pass all of these:

- **Earned:** it answers something the person did (a drop, a finished run), never plays unasked.
- **About the object:** the trash is a galaxy because things orbit there until recovered; the
  joke is also the model.
- **Short:** under 600 ms before control returns; anything longer is interruptible by the next
  input.
- **Honest:** it never hides state or delays work. The item is in the trash the moment it is
  dropped; the animation is only how it is shown.
- **Quiet the tenth time:** it does not escalate, and it has a reduced-motion form (a fade and a
  count) that keeps the meaning.
- **A colour of its own:** a place may own one distinct, flat, solid colour, the same in every
  theme, while the work surfaces around it stay in the house greys. Abstract and graphic, not
  realistic: the owner's trash was "not black ... an abstract concept to it, with the stars there,
  and a distinct color" (2026-12-06), a flat teal disc of white stars, never a dark photographic
  galaxy. Its springs are lively, with a visible overshoot ("very springy animations").

## The trash galaxy (the reference build)

- At rest the trash is just its icon in a corner of the canvas: a bare, muted glyph with no disc,
  border or card behind it, and its count as a small number beside it.
- Carry a card or a selection towards it: the glyph tints and swells; close by, it bursts open on a
  spring into a flat disc of the place's colour scattered with white stars and sparkles, and the
  carried thing is drawn inside as a white line drawing with its name. The card squashes towards it.
- Drop: the card is in the trash at once; its drawing pops, the disc bounces once and springs shut
  into the bare glyph, and the count ticks.
- Open the trash: the same disc grows large from the glyph and is the place itself, every item a
  white drawing on it with its name on hover; drag one out to restore it where you drop it. A quiet
  list beside it has Restore, Delete for good and "Empty" with a confirmation.
- Undo restores at once. The keyboard path is Delete to send, and the trash panel is a list with
  Restore and Delete for good.

## A character's thoughts (the reference build: the council, 2026-12-10)

- What a character wears (its name tag) sits on it, on the head's top corner, never floating over
  it; what it thinks rises from what it wears, newest nearest, like a message thread.
- Two or three thoughts out at a time, weighed by size (a picture counts two); the rest fold into
  one history button with a count that opens the whole account. A thread that grows forever is a
  log, not a thought.
- Each kind of thought shows what it is before it is read: a goal as a ring that fills, a kind of
  work as an icon that moves the way the work does, a look at the thing being worked on.
- They are objects with weight: they spring in from where they come out of and lean as they land,
  the others are pushed up on the same spring, the history swallows what goes past the top, and at
  work they bob out of step. With reduced motion they are simply there.
- Characters working together face each other and their thoughts become one conversation between
  them, each on its own side, each keeping its newest. Characters standing in a row keep room for
  each other's tags and thoughts: nothing they wear covers a neighbour.
