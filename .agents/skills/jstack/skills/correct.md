# Correct

Use when the person keeps correcting agents in this repository for the same mistakes, and wants the repository changed so the next agent cannot make them: `/jstack correct`. Run it again each time the person corrects you. It tries architecture first, then types, then a lint whose error names the fix, then a test, and writes docs last, and proves each new check fails on a real past mistake.

The person keeps correcting agents in this repository for the same mistakes. Change the repository so the next agent cannot make them.

Assume every contributor is an agent that sees only the files it opened, copies the nearest example, and takes the shortest path that compiles. Design the repository so a change that looks right from one file is right for the whole repository.

## Find the mistake classes

First, read the record of past mistakes:

- recent commits and reverts, and commits whose message says "again", "really", "restore" or "put back";
- review comments on recent PRs (`gh`);
- the agent instruction files: `CLAUDE.md`, `AGENTS.md`, `project.md`, and the rules and design documents they point to, especially dated entries that quote the person;
- comments in code that explain a workaround;
- the person's corrections in past sessions: grep the transcripts in `~/.claude/projects/<slug>/` for their typed messages (the slug rule and record types are in **recall**, `skills/recall.md`), with read-only subagents so the transcripts stay out of your context;
- the session memory directory, `~/.claude/projects/<slug>/memory/`, where a correction is often saved as a note. A memory note is a reminder only one agent reads; finding one here means the rule is not yet in the repository.

Group the mistakes into classes. A class counts once it has happened twice. Cite each instance: the commit, the PR comment, or the session id and date with the person's words quoted exactly.

## Fix each class at the highest level that works

1. **Eliminate it with architecture.** Give each piece of state one owner and each task one supported way. Hide internals so the wrong import fails. Replace hand-synced lists with one source of truth. Delete old ways and dead code an agent would copy.
2. **Enforce it with types so the bad state cannot be written.** If bad code still compiles, add a lint or CI check whose error names the file, type, or function to use instead. If the pattern is already common, fail only when a change adds more: a ratchet, a count with a baseline it may not rise above (**Ratchet, Do Not Remind**, `principles/ratchet-do-not-remind.md`).
3. **Test the behaviour.** Fix or delete any test that still passes when the behaviour it checks breaks, or that fails when only the internals change (**Test Behaviour, Not Implementation**, `principles/test-behavior-not-implementation.md`).
4. **Write docs or agent rules last, only for judgment calls.** For a recurring decision in
   jstack, use `playbooks/skillopt.md` to test whether a proposed rule transfers to other jobs.

## Fix and prove

Then fix the most frequent classes now, one commit each. Prove each new check fails on a real past mistake: check out or re-create the mistaken change, run the check, and keep its failing output as evidence. Run the same command locally and in CI, through the gate `project.md` names. Exceptions go on the offending line with a reason, an expiry date, and the approval of the person who owns the rule; an agent never approves its own exception.

A check, lint or test added here is a pin: it is never loosened later to make a change pass (`SKILL.md`, "A pin is not an output").

## Keep the rule table

Last, keep a table in the agent instruction file (`CLAUDE.md`, or `AGENTS.md` where there is no `CLAUDE.md`, or the rules document `project.md` names) that pairs each rule with what enforces it. When the person corrects you, fix the mistake and add the rule. If the rule was already there and nothing enforces it, that is a repeat, so fix it at the highest level in the same change. Drop a rule once its mistake cannot happen.

**Reply:** each class with its evidence, the level you picked, and why a higher level did not work.

Source: adapted from pstack skills/correct, MIT; changed for jstack.
