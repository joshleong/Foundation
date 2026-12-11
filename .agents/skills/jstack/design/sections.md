# Sections: containers that hold cards

Read this before drawing or changing a container on a canvas that holds cards: a region of the board
with a name, a place on the grid, a shape, and the things that run in it. It is a carrier and a face
like a card (`cards.md`), but larger, and a person reads and edits its name while working on what is
inside. The owner's review of 2026-12-09 set the rules below; his words are quoted where a rule is
his.

## Its tools

- **Tools come out inside its own bounds.** When a container's tools come out, its panel moves in
  to make room: no neighbour moves and nothing on it is covered. One container's tools are out at a
  time.
- **What comes out to be used is larger than what rests.** Tools a person reads and aims at get the
  28 px control height and 14 px words; the rest state stays quiet.
- **Archive before delete.** Taking a container away keeps what it holds, and it can be brought
  back; delete is the second, worded, asking button. Archiving removes nothing it holds.
- The name is pressed to edit, in place, in its own type.

## Tools of different kinds are kept apart

"Separate the primitives bar from the [agent] icons, and also separate the vm and the open app
(vibe code application into a bottom bar for the section."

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
  something you add like a note: it gets a foot bar along the bottom edge, the carrier's width,
  drawn with the same parts as a card's tray (`cards.md`, Chrome in use).
- When the tools do not fit, the ones used least fold first into one "more" control; the name, the
  marks and remove never fold, and the name ellipsizes last.
- **On call for the one in hand.** Pointing at one container never brings out another's tools; an
  add button that shows on every container at any hover is a fault.

## Two menus, by where you press

"Context menu when over the bar should show more of the features of the section."

- Over the head: the container's own features in words (rename, fit, layout, agents, wiring view,
  split and insert, pick, archive).
- Over its paper: what can be put there. Neither repeats the other (`panels.md`, Menus).

## Picking several

"I should be able to shift select multiple sections whether they are blank or filled and have a
context menu show up, and a right click context menu that allows me to merge or split them."

- Shift+click adds a container to the pick or takes it out, empty or full alike. Each picked one
  wears the one selection ring (`tables.md`, What is picked); nothing else marks it.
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
- A card docked to a container's side shows its guide only when it is carried into that side's band
  (`guides.md`, rule 10).

## Check

- Bring one container's tools out: did any neighbour move, or anything on it get covered?
- Point at one container: did any other container's tools show?
- Read the head left to right: does each group hold one kind of thing?
- Point at the shape tools: is there a pill or a box round them? Take it away.
- Pick three containers that do not make a rectangle: does the menu say why merge is not offered?
- Archive one and bring it back: is everything it held still there?
