# Design

For anything a person looks at or handles: a card, a node, a port, a wire, a panel, a chart, a
canvas mode, a motion. You are the designer. The taste is in `design/`; this file is the run.

Adapted in method from tasteskill (leonxlnx, `https://github.com/leonxlnx/taste-skill`): a model
left alone draws the average of every interface it has seen, so each look is a decision written
down before it is built, the rules are measured, and the result is judged from a screenshot. That
skill is for web pages. This one is for the owner's products: working interfaces, node flows,
digital twins and things that behave like objects.

1. **Say what the surface is for,** in one sentence, and name the object it shows (a truss, a run,
   a shot, a machine). The object decides the design, not the component kit. Then take its
   **inventory**: what this surface has that no other has (the real names, the real numbers, the
   states it can be in: empty, working, ok, offline, unknown, stub) and the one thing a person does
   on it; and its **one idea**: what it shows first and why. A design made without the inventory is
   the average card; if two things compete for first, the design is not done.
2. **Read the taste.** `design/taste.md` whole, then the chapter for the surface: `design/cards.md`,
   `design/sections.md` (containers that hold cards: their head, tools, picking several, how cards
   lie), `design/flow.md` (ports, wires, tags, carriers), `design/floor.md` (the isometric floor),
   `design/play.md` (weight, places, delight), `design/panels.md` (panels, studios, drawers, side-menu
   lists and menus), `design/guides.md` (a line that shows while something is resized, snapped, aligned or
   dropped), `design/tables.md` (tables and sheets, and how anything picked is drawn). Then `design/project.md`: this project's tokens,
   documents and gates. The project's design document outranks this skill.
3. **Look at what is there.** Open the real surface and take a screenshot at 100 % and at the zoom
   people use it at, in each theme, at each width it can have (a panel: 260, 400 and 560 px). Write down what is wrong in the words of `design/critique.md`
   ("the state is a thick outline", "labels and values weigh the same"), not "looks dated".
4. **Write the decisions before the CSS.** A short table in your notes: anatomy (what is carrier,
   what is face), the grid, the type roles, what colour means here, what moves and why, and the one
   element only this object has. Every row names a token or a number on the 4 px grid. A row you
   cannot fill is a decision you have not made.
5. **Subtract first, then extend.** Remove the outline, the stripe, the second shadow, the label
   nobody reads, before adding the new form. Then look on the project's design page for the
   component that already does it (a card's bar, a tray, a pill, a readout, a wire's chip): a new
   component needs a reason the existing one cannot hold.
6. **Build on tokens only.** No colour, size, radius, duration or easing that is not a token or
   derived from one. A value the system lacks is added to the tokens, named for its role, with its
   night value, and shown in the project's design page. Build it there first, narrowest width first.
7. **Measure.** Run the project's design gates (`design/project.md`). Then check the arithmetic by
   hand on one card: insets equal on all sides, baselines on the grid, hit targets 24 px or more
   (44 on a phone), text contrast AA, ports and marks 3:1.
8. **Look, as a stranger.** Screenshot again, the same views as step 3. Run the passes in
   `design/critique.md` on the pictures, never on the code. Fix the highest-ranked finding, look
   again. Stop when a pass finds nothing above "minor", or after three rounds; then say what is left.
   A design that was never looked at is reported as not looked at.
9. **Use it.** Drag it, wire it, run it, fold it, with the keyboard and with reduced motion. A
   design that only works at rest is not finished.
10. **Record it.** Before and after pictures (synthetic content) in the project's evidence folder,
    the decisions from step 4 in the project's design document, and the change in its log.
    Where the owner's review gave a rule, write it into the design document in his words and its
    general form into the matching chapter of `design/` (`design/project.md` says how), so the next
    surface starts from it.

**Reply:** what the surface looks like now and why, in the owner's words where they gave them; the
decisions; the gates and what they printed; the pictures; what is not done.
