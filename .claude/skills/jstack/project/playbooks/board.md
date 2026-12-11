# Board

For putting work on Foundation's plan board (`docs/plan.json`) so another agent, in another
session, can pick a card up and finish it without asking anyone. A card is a brief. If it cannot be
built from its own words, it is not written yet.

1. **Read what is there.** List the board's open cards (`next`, `doing`, `review`, `backlog`,
   `needs-you`) and SPEC §7 for the area. A new card that repeats an open one is not added: the open
   one is sharpened, or moved up.
2. **Start from what the owner said.** Each card opens with his words, dated and quoted, when he
   gave any. A card with no words of his says where it comes from (a SPEC §7 entry, a finding from
   use, a gap another card left, a fault a swarm reported).
3. **One card, one thing a person can see.** The title is one plain sentence of what will be true
   ("A stack holds any primitive"), not a task ("Refactor stacks"). If the title needs "and" twice,
   split it.
4. **Write the body as a brief,** in this order:
   - what is there today, with the file or the shape (`MediaDoc.stack`);
   - the data shape to name first;
   - what to build, in the order to build it;
   - what must keep working, and the `CLAUDE.md` invariants it crosses;
   - how it will be checked: the spec or test by name, and what a person will look at;
   - what it must not do (spend, start a machine, push), when that is close.
5. **Choose the column honestly.**
   - `next`: buildable today by an agent on this computer, with what is installed. Order matters:
     the first card in the file is the first picked up.
   - `needs-you`: waits on a person's key, install, press or decision. Say exactly which.
   - `backlog`: planned, not ordered, or behind another card (name it).

   A card that needs a person is never dressed as `next` with the person's part buried in the body.
6. **Fit the fields.** `id` is lower-case words joined by hyphens; `kind` is `plan`, `hookup` (two
   things that exist, joined) or `bug`; `milestone` and `status` are ones the file lists; `area` is
   one already in use. A new milestone is added to `milestones` with one line of what it is for.
   `npm run plan:push` writes each new card's GitHub issue number back into the file.
7. **Nothing unfixed about security.** The repository and its issues are public. A gap that is
   open goes in `.private/`, not on a card.
8. **Check and say.** `npm run plan:check`, and the plan's test in `npm test`. In the reply, list
   the new cards by column, in pick-up order. `npm run plan:push` writes public issues: it runs
   when the owner has said to push.

**Reply:** how many cards, in which columns, the first three an agent would take, and which wait
on him.
