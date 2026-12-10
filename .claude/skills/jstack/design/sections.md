# Sections: containers that hold cards

A section is a region of the board that holds cards: it has a name, a place on the grid, a shape, and
the things that run in it. It is a carrier and a face like a card (`cards.md`), but larger, and a
person reads and edits its name while working on what is inside. The owner's review of 2026-12-09 set
the rules below; his words are quoted where a rule is his.

## Its tools stay behind it until asked

The owner, later on 2026-12-09, revising the rule below: "Perhaps the section header should push in the section as the icons push out behind from the section panel on both the top and the bottom … when you click the menu option the menu pushes out from the back and makes the section slightly smaller to accommodate … make the section header and footer a bit larger and more legible."

- **At rest a container shows its name and a menu, nothing else.** Pressed, its head and its foot push out from behind it inside its own bounds, and its panel moves in to make room, so no neighbour moves and nothing on it is covered. One container's tools are out at a time.
- **Archive before delete.** Taking a container away keeps what it holds, and it can be brought back; delete is the second, worded, asking button.
- **What pushes out is larger than what rests.** Tools a person reads and aims at get 28 px presses and 14 px words; the rest state stays quiet.

## The head is always out (superseded the same day by the section above; kept for the reasoning)

- **A container whose name a person needs at rest shows its head at rest.** "In the case of the
  section I think it's always good to have the header out there so you can see and edit the name of
  the section and see the other features." The head stands on the carrier in its faint tone at rest
  and takes the full carrier tone under the pointer: a tone step, nothing slides, nothing hides when
  the pointer leaves.
- **Nothing slides in from the top over a surface whose name is needed.** "The menu for a filled
  section should not animate the from the top, it should already be there." The slide-out chrome of
  a card (`cards.md`) is for things whose chrome is about handling them; a container's head is about
  what it is.
- The name is pressed to edit, in place, in its own type.

## Tools of different kinds are kept apart

"Separate the primitives bar from the neuron, agent council icons, and also separate the vm and the
open app (vibe code application into a bottom bar for the section."

- One bar holds one kind of tool. A head that holds several kinds splits them into groups, left to
  right, each parted from the next by room (no rule, no box round the whole):
  1. **Shape and layout:** how the container is cut and framed (split, fit, open as its own grid,
     how its cards lie).
  2. **What you add:** the primitives a person puts in it, and nothing else.
  3. **Its own marks:** who works here (agents), how it is seen (its wiring view, its clock), and
     remove.
- **Shape tools sit straight on the carrier.** "The fitting and meta section features at the top left
  should be rendered directly on the grey background." Tools that are about the container itself are
  drawn on its carrier with no pill, paper, border or shadow of their own. A box round them is a
  second carrier and a second thing to read.
- **What runs in the container goes at its foot.** A machine or an app that runs inside is not
  something you add like a note: it gets a foot bar along the bottom edge, the carrier's width, that
  slides up out of the foot under the pointer as a card's tray does.
- When the tools do not fit, the ones used least fold first into one "more" control; the name, the
  marks and remove never fold, and the name ellipsizes last.

## Two menus, by where you press

"Context menu when over the bar should show more of the features of the section."

- Over the head: the container's own features in words (rename, fit, layout, agents, wiring view,
  split and insert, pick, remove).
- Over its paper: what can be put there. Neither repeats the other (`panels.md`, Menus).

## Picking several

"I should be able to shift select multiple sections whether they are blank or filled and have a
context menu show up, and a right click context menu that allows me to merge or split them."

- Shift+click adds a container to the pick or takes it out, empty or full alike. Each picked one
  wears the one selection ring; nothing else marks it.
- With two or more picked, a bar offers what can be done to them together (merge, split into columns,
  split into rows), and a right-click on any picked one gives the same at the top of its menu.
- An action that needs a shape is offered only when the pick makes it (merge needs a rectangle).
  Otherwise the menu says why in one muted line; the action is not silently missing.

## How its cards lie

"There should be an option for an organized grid and free floating grid. Also on the context menu i'd
like to be able to unlock an object to be free floating so that it can overlap other objects and not
push them out."

- A container's cards lie one of two ways, chosen per container and shared: **organized**, where each
  card makes room for the others, or **free-floating**, where each stands where it was put and may
  overlap.
- In an organized container a single card can be **unlocked** from its menu: it floats over the
  others and they do not make room for it. Locking it puts it back. Overlap is the sign; an unlocked
  card gets no outline or badge of its own.

## Check

- Move the pointer away: is the name still readable and editable, and is every tool where it was?
- Read the head left to right: does each group hold one kind of thing?
- Point at the shape tools: is there a pill or a box round them? Take it away.
- Pick three containers that do not make a rectangle: does the menu say why merge is not offered?
