# Improve

One run finds the weakest thing a person meets in the product, improves it with one of the other
playbooks, proves the improvement, and writes down the score so the next run starts somewhere
else. Use it for "make it better", "keep improving", an improvement pass, or under a loop.

1. **Stand on green.** Fetch, work in your own worktree off the main branch, run the base checks.
   A red main branch is the whole run. Skip anything that waits on the person or that another
   session owns (a branch or worktree with commits in the last 24 hours).
2. **Read the scoreboard.** The project keeps one (`project.md`, "Records"). Read it first; write
   it last. If there is none, the first run makes it.
3. **Measure, do not guess.** Run the project's instruments that fit, one at a time
   (`project.md`, "Instruments"): the audit of every view, the panel and capture checks, the
   model sweeps, the timings, the ratchets, and the lists of what was promised and not done. A
   view no instrument can see is the first finding: give it one before judging it.
4. **Pick one target.** Rank the candidates by what a person loses, in this order: it does not
   work (will not open, wrong result, lost data) → it misleads (a stub that looks final, a number
   with no source) → it cannot be used at a narrow width or without the mouse → it is slow → it is
   hard to read → it is plain. Among equals take the lowest score on the scoreboard, then the one
   longest without a pass. Not the same subject more than 3 runs in a row. Say
   the target and the reason in one sentence.
5. **Score it before.** For a surface, the seven scores of the `design` playbook, from the
   pictures. For a tool's substance, write three to five checks a practitioner would make with
   their own files (an electrical engineer opening a real board package; a machine designer asking
   for a bill of materials, a joint's limits, an interference check) and mark each pass, partial
   or fail by running it. For a model, the checks of the `model` playbook. These are the
   acceptance for this run.
6. **Improve it.** Behaviour changes: `feature`. How it looks and reads: `design`. Its geometry:
   `model`. None of these: `cleanup`. One PR-sized slice. Real input wherever one exists. Never a
   mock presented as working.
7. **Score it after, on the same instrument.** The same captures, the same checks, the same files.
   An improvement that does not move a score or pass a check it failed is reverted and written
   down as tried. Look at the pictures yourself.
8. **Land it.** Evidence, the log entry, the board card, small green commits. Merging and pushing
   follow the standing rule for the session (ask unless the person has said to carry on).
9. **Write the scoreboard.** One row per target: the date, the scores before and after, the
   instrument, the evidence folder, and the next weakest thing seen but not fixed. Findings
   outside the slice become cards, not silent fixes.
10. **Teach the tools.** A defect an instrument could have caught gets a check in that instrument
    or a test, in the same run. A step done by hand twice becomes a script. A rule learned goes
    into the project's document, and its general form is proposed to the jstack source.

## Under a loop

Each wake is one run of the steps above. Between wakes nothing runs. End the loop when the last
3 runs each moved their target less than one point and found no failing check, and
say so: the next step is then a question for the person, not another polish pass.

**Reply:** the target and why it was chosen, the scores or checks before and after, what changed
for the person using it, the pictures, the gates run, what was tried and reverted, and the next
weakest thing.
