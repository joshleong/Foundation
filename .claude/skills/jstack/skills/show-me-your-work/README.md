# Show me your work

Use for "show me your work", for autonomous or multi-phase runs, and for work a person reviews after
stepping away. It keeps a reviewable decision trail: a TSV log with one row per decision (what, why,
evidence, result). It is local by default; commit it when a reviewer needs the trail to trust the
result.

Keep one canonical log.

## The format

A single TSV file, one row per decision. Cells stay single-line. Evidence is a pointer, not prose.

Copy `decision-log-template.tsv` (the header row, next to this file) to start a clean log, or let the
helper write the header. Columns:

- **ts.** ISO 8601 timestamp, UTC.
- **phase.** The phase or workstream.
- **decision.** What was chosen or done, one line.
- **why.** The reason in plain words. If a principle drove it, say it plainly, not as a jargon tag.
- **evidence.** A link or path that proves it: commit SHA, PR number, `file:line`, or an artifact,
  trace, capture or screenshot path. Never a paragraph.
- **result.** The outcome or predicate state: `tests green`, `reverted`, `pixel-diff 0`,
  `INCONCLUSIVE`, `open`.

An example, plain-spoken so a reviewer reads it at a glance:

```
ts	phase	decision	why	evidence	result
2026-05-24T09:02:00Z	frame	counted the work first, about 100 components and roughly 75 hours	wanted to know the size before starting a long run	commit 3a9f1c2	found 5 things to sort out before starting
2026-05-24T09:40:00Z	harness	took screenshots of the old version before changing anything	so we can compare old against new and catch any visual change	scripts/snapshot.mjs, baseline/	saved 120 reference screenshots
2026-05-24T11:15:00Z	widget	moved the widget styles over without changing how it looks	keep the change small and the result identical	commit 7c21e0a, pixel-diff 0	looks identical, tests pass
2026-05-24T12:30:00Z	widget	threw out a helper's work because its screenshots were blank	checked the real files instead of trusting its summary	worktree reset	reverted, tightened the instructions for next time
```

## Logging a row

Write each entry the way you would tell a teammate what you did. Plain words, concrete actions, no
AI speak or abstract jargon (`writing.md` applies to log text too).

Use the helper, which runs anywhere node runs (Git Bash, PowerShell, cmd, macOS, Linux):

```
node <jstack>/skills/show-me-your-work/log.mjs <logfile> <phase> <decision> <why> <evidence> <result>
```

`<jstack>` is the folder that holds `SKILL.md`. The helper stamps `ts`, creates the log's folder and
writes the header on first use, replaces stray tabs and newlines with spaces, and prefixes any cell
starting with `=`, `+`, `-` or `@` with a single quote, so generated or user-supplied text (a PR
title, a file name) cannot become a formula when a reviewer opens the log in a spreadsheet. It
appends and never overwrites. A hand-written append works too, but mind those same bytes if cells
come from generated or user-supplied text.

Log decision points and checkpoints, not every action: a fork chosen, a unit completed with its
verification result, a pivot or revert with its trigger, a blocker surfaced, a gate fixed. For loop
runs, one row per iteration. Skip the trivial and self-evident.

## Runs and `start` rows

A run is one agent conversation, including its later turns and any summary of it. A pickup, a
replacement agent, or a new chat starts a new run.

When a run adds to a log that already has rows, its first row has phase `start`, and so does its
first row after another run's `start` row. So a run that comes back to a log in a later turn first
reads the log's last rows to see whether another run wrote since. A `start` row names the `ts` range
of the rows before it that this run did not write, and its evidence names this run, such as its
session id or agent id. Use phase `start` for nothing else.

## Where it lives

By default the log is a working artifact, not committed. Keep it at `decisions.tsv` in the work
folder, or `.audit/<task-slug>.tsv` when several efforts run at once, and leave it out of git. When
several agents log at once, each writes its own file (**Separate Before Serializing Shared State**,
`principles/separate-before-serializing-shared-state.md`), and the lead merges them where they are
read.

Commit it only when the work is ambitious enough that a reviewer needs the trail to trust the
result, and where `project.md` says evidence lives.

## Rules

- **Append-only.** A wrong call gets a new row that supersedes it. Never edit or delete history.
- **Prefer evidence produced by committed scripts** over hand-made one-offs (**Encode Lessons in
  Structure**, `principles/encode-lessons-in-structure.md`).

## Audit the log against the transcript

At the end of the run, before handing back, check that the log told the truth. Read this run's own
transcript. In Claude Code it is the newest `.jsonl` file directly in
`~/.claude/projects/<slug>/`, where the slug is the workspace path with each `/`, `\`, `:` and `.`
changed to `-`; its `<session>/subagents/` folder holds the subagents' transcripts. Read only this
workspace's folder. Do not glob across other projects' folders: that reads unrelated private chats.

Walk this run's rows against what actually happened. Each stretch of them begins at one of this
run's `start` rows, or at the first row if this run created the log, and ends at the next `start`
row of another run.

- Check that every row maps to a real decision or action.
- Check that each row's evidence resolves and shows what the row claims.
- A fork, pivot or abandoned approach that shaped the work but is not logged is a gap. Add it.

Correct the log, not the story. The audit never edits or removes a row, even an invented one. When a
row records neither a real decision nor a real action, or its claim or evidence is wrong, add a row
that supersedes it with what actually happened and a pointer that resolves. This audit does not check
rows outside this run's stretches. If this run's own work shows one of them is wrong, supersede it
like any wrong call.

## Cross-model review of the trail

Before handing back, spawn a subagent on another vendor's model than the one that did the work,
through the CLI `harness.md` names, when one is signed in. Self-review is not a substitute. If no
other vendor's CLI is signed in, spawn a fresh Claude subagent that did not do the work, and say in
the Attention section that the review was same-vendor and why. Set its effort for the job as
`harness.md` says.

The reviewer reads the audit trail and the run's transcript, then flags what the person should pay
attention to. It is not a redo of the work; it is a scan for what is suboptimal or risky:

- decisions logged with weak or absent evidence;
- verification steps skipped, or claimed without proof in the transcript;
- choices that look risky in hindsight (premature, scope-creeping, papering over a symptom);
- gaps the person would otherwise miss on a casual skim.

Every reply for a run that produced a trail ends with an "Attention" section. Lead with the
reviewer's model on its own line (`reviewed by <model>`), then list each flag, pointing to specific
rows or moments. "No flags" is a valid value. The model name is not optional.

## Reviewing the trail

Read top to bottom, follow the evidence pointers, spot-check. GitHub renders a committed TSV as a
table. In a terminal, `column -s$'\t' -t decisions.tsv` renders it in Git Bash, macOS or Linux, and
`Import-Csv decisions.tsv -Delimiter "`t" | Format-Table` renders it in PowerShell.

## Composing this skill

Other skills route their audit trail here instead of inventing one. Reference it by name and let it
own the format. Do not restate the columns.

Source: adapted from pstack skills/show-me-your-work (SKILL.md, references/decision-log-template.tsv, scripts/log.sh), MIT; changed for jstack: the helper is a node script that runs on Windows as well.
