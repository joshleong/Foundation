# Feature

You own the design. Plan it, have it built, review it, prove it.

1. **Trace the subsystem.** Read the code the feature passes through, end to end: the shape in
   `packages/protocol`, the route, socket or tool in `apps/server/src` that serves it, the panel in
   `apps/client/src` that draws it, and the area's doc. Read the plan card or SPEC §7 entry if the
   feature is one, including how it says it will be checked.
2. **Check the invariants it touches.** List the `CLAUDE.md` invariants the feature crosses (a
   board write, a delete, a person's press, a viewer, a private conversation, a LAN request, a
   sealed key, an agent's run). Each one becomes a constraint in the design and a test, not a
   later fix.
   When the feature is "make this as good as the real thing" (a table as a spreadsheet), list what
   the real thing does and build the list, not a sample of it. A known open-source library may
   supply the tedious part (formula.js for functions): read its licence, name it in the commit and
   beside the code (`design/project.md`, Taking something from outside).
3. **Sketch two shapes, pick one.** Types, signatures and module boundaries, before any logic. Pick
   the one where each piece of state has one owner, each task has one way to do it, and callers
   need to know least. Prefer extending an existing shape (a card kind, a board section, a tool)
   to adding a parallel one.
   For anything drawn, do `playbooks/design.md` steps 1 to 5 here: the inventory, the one idea,
   the taste, what is there, and the component it extends.
4. **Subtract first.** Remove what the feature makes dead or redundant before adding to it.
5. **Plan the throughput,** as four task-list items. Write `n/a: <reason>` rather than dropping one.
   - Blocking first steps: the shape and anything every slice needs.
   - Independent slices: disjoint files that can be built in parallel.
   - Shared state: files or keys two slices would write. Split them, or serialize.
   - Smallest safe split: if one builder is best, say why.
6. **Build in verifiable units.** Each unit ends in a gate from `SKILL.md` before the next starts.
   Delegate code to a subagent with a full brief when the work is more than a handful of edits;
   keep the design and the review in the lead.
7. **Prove it on the matching surface.** Server tests for the shape and the invariants, `#/design`
   and the running app in day and night for the interface, the e2e spec for anything two people or
   two layouts see. Anything drawn goes through the `design` playbook's look (steps 7 and 8). Save the evidence. A wrong surface or an "inconclusive" result is not a pass:
   say so. What the client computes and the server computes (a formula, a count) is checked to be
   the same value from both. Then use it as a person would, the whole job, and take 2× close-ups
   of every state it can be in.
8. **Document it.** SPEC §3 and §7, the area's doc, and the card's column in `docs/plan.json`.
9. **Stress a contested design.** If two shapes were close, try to break the chosen one with a run
   (a failing test, a repro) before calling it done. Only findings proven by a run count.
10. **Order the commits** small and green, and stop. `plan:push`, a push or a PR waits for the
    person's word; once given, merge by fast-forward, push, and say what was not checked.

**Reply:** what was built, what was chosen and why, the throughput plan, the gates and their
output, the evidence folder, open decisions.
