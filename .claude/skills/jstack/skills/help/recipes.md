# Prompts worth copying

Use when someone asks for an example prompt, or when **help** (`skills/help/README.md`) hands back one. Swap in the real panel, table, file and done check. Informal wording works.

## Understand

- `/jstack read <issue or card>. restate the underlying issue in your own words, in plain english.`
- `/jstack in your own words: <long or messy ask>`
- `/jstack sharpen: <the prompt you're about to send>`
- `/jstack reframe: <what you're building, in your own words>`
- `/jstack investigate why the board drops a card when two people move it at once. give me what we know, what data you used, and your best hypotheses. don't change any code yet.`
- `/jstack use how to understand the sync engine. then use why to find out why it broke last week.`
- `/jstack recall my work on the inspector panel from last week, then read <issue>.`
- `/jstack teach me why the table virtualises rows this way and not with a fixed row height. what did you trade off?`
- `/jstack take over this branch. read the decision log, find what's done, and continue. don't redo finished work.`

## Build

- Bug: `/jstack a card dragged onto another grid comes back after a reload. repro first, then fix and verify.`
- Bug in the app: `/jstack repro this with the verify skill. if it repros on main, fix it and show me a video as proof.`
- Bug with a cheap test: `/jstack the sync queue applies a retried write twice. repro it first. if there's a cheap test path, tdd it. then fix and rerun.`
- Feature: `/jstack add column sorting to the members table. the current export stays byte-identical. verify both.`
- Refactor: `/jstack move the card chrome into one component, zero behaviour change. capture every card at both themes first and prove the captures are unchanged after.`
- Perf: `/jstack opening a 10,000-row table takes 4 s on the seed data. trace it, fix the measured cause, show me before and after.`
- Cleanup: `/jstack clean up the settings panel code. same behaviour, less code. show me what you deleted.`
- A part: `/jstack model the hinge bracket for the lid. two M4 holes, 3 mm wall, sweep the lid through its full travel and show me the least gap.`

## Design and plan

- `/jstack prototype three options for the empty state of the inspector panel. screenshots in day and night for me to compare.`
- `/jstack redesign the card header. write the decision first, then show it on the design page at every width before any screen uses it.`
- `/jstack we need offline edits on the board. architect it first, and answer open questions with prototypes. let me review before proceeding.`
- `/jstack write a tutorial for how i would use the new layout package first. then teach me why it beats the current one.`
- `/jstack use arena for a second opinion on this thread and our approach.`
- `/jstack turn this design into a plan. small verifiable PRs, each with its own verification steps.`
- `/jstack plan the migration of the grid renderer to WebGPU. small verifiable PRs. the result must match the original exactly, bugs included.`

## Review and ship

- `/jstack interrogate the whole branch, but sceptically. don't change anything yet. no nitpicks unless it's a real bug or regression.` Read the Dropped list too.
- `/jstack no-prose on .claude/ and the docs folder.` It audits agent-facing markdown, encodes enforceable rules in code and lints, and prunes the rest by blinded ablation.
- `/jstack create a formal verification skill: prove two people's edits to one card never lose either edit, even when the sockets reconnect and retry.` After merges or refactors in that code: `/jstack maintain the formal verification.`
- `/jstack swarm: check every package under packages/ against its check script. one worker per package. one report.`
- `/jstack open the pr. small ordered commits, evidence in the description.`
- `/jstack babysit this pr. get it green.` For status only: `/jstack check on pr <number>. anything outstanding?`
- `/jstack land the stack.` (This is your word to merge it.)

## Away and back

- `/jstack I'm going to bed. <goal> in a fresh worktree off main. done means <checks>. keep a decision log. don't ask me before committing. /loop until done. if you're truly stuck after a few hours, stop and write up why.`
- `/jstack show me your work: catch me up on what you did last night.` Read its Attention section first.
- `/jstack ketchup` catches you up on this session since your last message and lists every call that waits on you.
- `/jstack full autopilot on this queue. each item is independent.`
- `/jstack autopilot these changes, but don't merge. i'll land them.`
- `/jstack reflect. capture what we learned so the next run doesn't repeat it.` Approve only edits that change a future decision.
- `/jstack bro` restates the last reply in plain words.

Source: adapted from pstack skills/poteto-help references/recipes.md, MIT; changed for jstack.
