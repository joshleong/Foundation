# Automate me

Use for "automate me", "create, update or refresh my mode skill", "turn my preferences or working style into a skill", or wanting agents to follow how the person works: `/jstack automate me`. It drafts or revises one personal `-mode` skill from the person's own Claude Code history and their answers, to use alongside jstack.

A guided flow for turning the person's working conventions into a skill agents will follow. The output is one `-mode` skill tailored to them (for example `jay-mode`, `priya-mode`).

This skill orchestrates three others: an inline mining pass (step 1), skill authoring (the session's skill-authoring skill when it has one, as `harness.md` names it, or else the **Authoring a skill** playbook, `playbooks/authoring-a-skill.md`), and **unslop** (`skills/unslop.md`) for prose discipline. It sequences them. It does not replace them.

## Flow

### 0. Check for an existing skill

Look recursively for `.claude/skills/**/*-mode/SKILL.md` in the repository and `~/.claude/skills/**/*-mode/SKILL.md` for the person, matching their handle. Mode skills can live in a personal category directory (`.claude/skills/<handle>/`), not only at the top level. If one exists, confirm intent with the session's question tool (`AskUserQuestion` when it is offered; plain text otherwise), unless they already said "update my skill" or similar:

- Update the existing skill (default for repeat runs)
- Start fresh (rare: ask why before doing it)

Update mode changes the rest of the flow:

- Step 1 mines only history since the skill was last edited: `git log -1 --format=%cI <path>` for a skill in git, or the file's modification time for one in `~/.claude/skills/`.
- Step 2 asks what has changed or is missing, not what to capture from zero.
- Step 4 edits the existing file in place. Preserve sections the person has not contradicted. Revise ones with new evidence. Add new sections only for genuinely new rules.

### 1. Mine their history

Locate the active workspace's transcripts before fanning out: `~/.claude/projects/<slug>/*.jsonl`, plus the folders of this repository's worktrees (`<slug>--claude-worktrees-*`). The slug rule and the record types are in **recall** (`skills/recall.md`). Use only those folders. Do not glob across `~/.claude/projects/*/`: that crosses workspace boundaries and reads private sessions from unrelated projects. Read the memory directory (`~/.claude/projects/<slug>/memory/`) too: notes saved there are often the person's stated preferences.

Survey recent sessions within that scope for recurring patterns. Run several parallel read-only subagents across slices of history (for example the last 2 to 4 weeks, split into 3 slices so each has enough material), each `subagent_type: "Explore"` with a model and effort per `harness.md`. Each slice-mining subagent reads transcripts from the workspace-scoped paths the lead gives it, looks at the person's own typed messages first (records of `type: "user"` with `origin.kind: "human"`), looks for the signals below, and returns a short structured list of patterns it saw with evidence pointers (session id, date, the person's words quoted). Default signals worth hunting:

- Response preferences (length, tone, format, "dumb it down" corrections)
- Delegation habits (subagents, models, specialised workflows, parallelism)
- Verification posture (what "done" means, unit tests against a live repro, reviewers, screenshots)
- Code and prose discipline (style, principles cited, lint and format tools)
- Process conventions (worktrees, commits, PRs, review and merge tooling, when to push)
- Meta preferences (fixing skills mid-task, proposing new ones)

Cross-check across slices before elevating a signal. Patterns seen in 2 or more slices are high-confidence. Lone signals are weak and usually get dropped.

### 2. Ask the person directly

Mining misses intent that has not come up yet. Use the structured question tool (multiple choice) rather than asking the person to type from scratch.

Shape: one or two questions with 4 to 6 options each, multi-select for category questions. Start broad ("Which areas matter most?"), then follow up on selected areas with specific options. After the structured rounds, one free-form question catches anything the options missed.

Do not dump 20 questions.

### 3. Cluster findings

Group the combined signals into sections. Common ones (use only what applies):

- **Response style**: length, tone, format.
- **Autonomy**: how much to do without asking, connector and tool use.
- **Understand first**: which skills to reach for when scoping or investigating a change.
- **Subagents**: default, parallelism, model to task, specialised workflows.
- **Prose and code discipline**: principles, lint tools, style guides.
- **Review and verify**: repro posture, verification skills, live-testing tools.
- **Process**: git worktrees, commits, PRs, review and merge tooling.
- **Skills**: skill-authoring habits, fix-the-skill-first, proposing new skills.

jstack's `SKILL.md` shows the shape. Read it for granularity. Do not copy its content. The person's rules are not the same as jstack's, and where they overlap the mode skill points at jstack rather than repeating it.

### 4. Draft the skill

Author it with the skill-authoring skill or playbook named above. Placement:

- Path: preserve an existing mode skill's category. For a new mode, use `.claude/skills/<handle>/<handle>-mode/SKILL.md` when the repository has an established personal category for that handle. Otherwise default to `.claude/skills/<handle>-mode/SKILL.md` in the project, or `~/.claude/skills/<handle>-mode/SKILL.md` if the person prefers a personal skill that follows them across repositories.
- Handle: the person's first name or chosen identifier.
- Front matter `description`: trigger on their name, `/<handle>-mode` and "work in their style", not on generic keywords like "write code" or "review PR".
- Front matter formatting: valid YAML. Keep `description` as one YAML scalar. Quote it, or use `description: >-` with indented continuation lines, when punctuation or wrapping requires it.
- Front matter `disable-model-invocation: true` by default. Opt out only if the person explicitly wants their mode to apply on every turn.

### 5. Iterate on prose

Apply **unslop**, `writing.md` and the authoring skill's writing guidelines to every line.

Show the draft to the person and take feedback. Expect several iterations. Cut hard. A mode skill is not a manual.

### 6. Land it

For a skill in the repository: work in a worktree off the main branch and commit it by path. Pushing and opening a PR wait for the person's word, and `project.md` may say more. For a personal skill in `~/.claude/skills/`: write it after the person approves the draft, and say where it is.

## Guardrails

- **Do not overfit to one session.** A preference stated once and contradicted another time is noise. Require multiple instances before codifying it.
- **Do not be clever.** Restating other skills' contents, inventing metaphors, or writing "poetic" prose for an agent reader is cost without benefit. Keep it operational.
- **Reference, do not inline.** Other skills the person relies on appear as path references, not pasted excerpts. The same holds for any principle docs they maintain elsewhere.
- **Keep sections minimal.** Only add a section if the person has a specific, non-default rule there. "Communicate clearly" is not a section. "Short paragraphs. Tables when comparing options. Bullets only when items are parallel." is.
- **Name conventions generically.** Use "the person" or "the user" in imperatives, not the author's first name.
- **Do not force symmetry.** If a person has no process rules worth writing down, skip the Process section entirely.
- **Keep private things private.** A repository skill is read by everyone with the repository, and a public repository by everyone. Leave out personal details, other people's names and anything from an unrelated project.

## Evaluation

A `-mode` skill is subjective output. A test-and-iterate benchmark loop is not useful here. Check it with the person: does it read like them? Did it miss anything? Then land it.

Run a description-tuning loop only if the skill's trigger accuracy turns out to be a problem in practice.

## When not to use

- The person wants a task-specific skill, not working conventions: the **Authoring a skill** playbook alone, with no mining.
- The person wants to capture one narrow workflow (for example "how I write commit messages"). That is a regular skill, not a mode skill.

Source: adapted from pstack skills/automate-me, MIT; changed for jstack.
