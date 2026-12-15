# Setup

Use to choose which model and reasoning effort jstack uses for each role, at a budget the person picks: `/jstack setup`, "configure jstack models", "jstack budget", or changing jstack's model choices. It detects the models this session can start, writes `~/.claude/rules/jstack-models.md`, and then offers once each to make a verification skill and a formal verification skill for the project.

Write `~/.claude/rules/jstack-models.md`, a rule file that sets jstack's model per role. Claude Code loads every `.md` file in `~/.claude/rules/` into each new session, so the role lines are in context for every later run. `harness.md` holds the full model map and says how a skill reads these lines; this skill only writes them.

## The value format

Each role's value is one of:

- `<model> <effort>`, such as `opus xhigh`. `model` is a value the `Agent` tool's `model` field accepts (`opus`, `sonnet`, `haiku`, `fable`); `effort` is a value its `effort` field accepts. The effort is the last token.
- `codex`: a seat run through the Codex CLI (ChatGPT models). Optional, and used only when that CLI is installed and signed in.
- `gemini`: a seat run through the Gemini CLI. Optional, used only when that CLI is installed and signed in.

A CLI seat takes no effort token: it runs on the model and level its own CLI is set to, and `harness.md` says how to pick another model for one run.
- `inherit-parent` or `auto`: the role runs on the session's own model, so the `Agent` call omits `model`.

How a CLI seat is started (the command, closing its standard input, where its answer goes) is in `harness.md`.

## Steps

### 1. Detect available models

Enumerate what this session can start:

- **Claude models.** The values the `Agent` tool schema lists for `model`, each with the values it lists for `effort`. That is the dependable source. Write a real model only as `<model> <effort>` from those lists.
- **CLI seats.** Check each CLI once: that it is on `PATH` (`codex --version`, `gemini --version`) and that it is signed in, by the check `harness.md` gives for it. A CLI that is missing or signed out is not available. Do not sign it in for the person and do not ask for its credentials; tell them it is optional and how to sign in themselves.

If you cannot detect any Claude model, ask the person to paste the model names their plan offers. Never write a real value you have not confirmed is available. `inherit-parent` and `auto` are always valid even though they are not detected values.

### 2. Load current state

The default role-to-model mapping is the rule shape in step 5. Start from the first of these that exists, and treat its `# budget` line and its role values as the current choices:

1. `~/.claude/rules/jstack-models.md`, from an earlier run of this skill.
2. `~/.claude/rules/pstack-models.md`, written by pstack's Claude Code adapter.
3. `~/.cursor/rules/pstack-models.mdc`, written by pstack in Cursor (read it; never edit or delete it).

Otherwise start from the defaults.

**Retired roles.** A line whose role is not in step 5, such as `hardest tasks`, `architect runners`, `reflect tooling`, or `why investigators`, is from a retired role. Drop it.

**Cursor slugs.** A value from a pstack file may be a Cursor slug. Map it before anything else:

| pstack value | jstack value |
|---|---|
| `claude-opus-<version>-<effort>[-fast]`, such as `claude-opus-5-5-xhigh-fast` | `opus <effort>`; drop `-fast` |
| `claude-sonnet-<version>-<effort>[-fast]` | `sonnet <effort>` |
| `claude-fable-<version>-<effort>` | `fable <effort>` |
| `gpt-*` or another ChatGPT or Codex slug | `codex` |
| any `gemini-*` slug | `gemini` |
| `auto`, `inherit-parent` | unchanged |
| `opus high` style values (pstack's Claude Code adapter already wrote these) | unchanged |

**Old pstack defaults.** Some values in a pstack file are its old defaults, not the person's choices. Replace these, and tell the person which ones you replaced:

- Older pstack defaults put another Gemini model, then `gemini-4-neon-high`, in the panel seat; later ones put `gemini-4-neon-xhigh` there. All of them map to `gemini` above, so a Gemini entry in a panel role (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`) stays as the `gemini` seat.
- A pstack rule without its `# defaults: 3` line comes from an older setup, which wrote a line for every role, so some of its values are old defaults:
  - An `arena cross-judge pool` list of exactly one Fable entry, one Opus entry, and one Gemini entry, in any order, takes the role's step 5 list. Fable and Opus are one vendor, so the Fable entry could judge only where the Opus entry also could.
  - A `# budget: unlimited` line becomes `large`, because no role runs above `xhigh`.
  - If the rule has no `# defaults: 2` line either, an old slug is one that matches `grok-*`. An old slug in `feature, refactoring`, `bug-fix`, `perf-issue`, `hillclimb`, or `swarm workers` takes the role's step 5 default. In a panel role, a list of exactly one Opus entry and one old slug, in either order, takes the role's step 5 list. In any other list, each old slug becomes `opus high`.
- **Fable in a panel.** pstack's default panels (`arena runners`, `interrogate reviewers`) were one Fable, one Opus and one Gemini entry. jstack runs Fable only when the person names it for a task, or after two Opus runs of one brief failed its check, so a panel list that is exactly pstack's default (one Fable, one Opus, one Gemini, in any order, after mapping) takes the role's step 5 list. A Fable entry in any other list, or in a list the person built, is their choice and stays.
- **No reading line.** A rule from pstack has no `search and reading` line; add it with its default.

Every other value is the person's choice and stays, including an old slug in any other role and every `inherit-parent` or `auto` value. The output is always the jstack file; the pstack files are never rewritten.

### 3. Budget, map, and confirm

**(a) Ask for a budget.** Use the session's structured question tool (`AskUserQuestion` when it is offered) over free text. Offer these three options with these exact labels, and name the current budget when the rule records one. With no rule, say that `large` matches the skill defaults.

- `large: xhigh reasoning`
- `medium: high reasoning`
- `small: medium reasoning`

**(b) Apply it.** Build the working table from the defaults, and on a re-run keep any role the person changed by family, list, or alias (`inherit-parent`, `auto`). The families are `opus`, `sonnet`, `haiku` and `fable` (each its own family, all one vendor), `codex`, and `gemini`. Each role has a target effort, which is its default's effort moved by the budget. `large` keeps it, `medium` lowers it one step, and `small` lowers it two steps, on the ladder `xhigh` > `high` > `medium` > `low`. No role runs above `xhigh`, so `max` is never written, and a target at the bottom of the ladder stays there. Most defaults are at `xhigh`, and each budget label names where those land.

Set the effort token of every real value in the role, panel entries included, to the role's target. If the result is not a detected model and effort, use the same family's detected value with the highest effort at or below the target, else mark the role as needing a choice. `inherit-parent`, `auto`, `codex` and `gemini` do not change. So `medium` turns `opus xhigh` into `opus high` and `opus high` into `opus medium`, and `small` turns them into `opus medium` and `opus low`. The `sonnet medium` default for reading moves to `sonnet low` under `medium` and stays at `low` under `small`, the bottom of the ladder.

**(c) Show the roles and confirm.** Show every role with its value, marking any real value not in the detected set, and any CLI seat whose CLI is not available, as needing a choice. Also list each line step 2 dropped or replaced. Ask whether to accept as-is or change specific roles, offering the detected models at `xhigh` or below, the available CLI seats, and `inherit-parent` and `auto` (both mean: this role runs on the session's model) as the options. Prefer the structured question tool over free text.

- For panel roles (`arena runners`, `interrogate reviewers`) the value is a list, and one subagent or CLI run goes per entry, alias entries included, so the list length sets the count. A CLI seat that is not signed in at run time is dropped with a one-line note (`harness.md`, "Panel seats from other vendors"). With every CLI seat dropped, the panel is the Opus seat alone; add a second Claude entry, such as `opus xhigh`, if the person wants two seats either way.
- `arena cross-judge pool` is also a list, but Arena runs one judge. It tries only values from a vendor other than the session's, in list order, so order it by preference. Fable, Opus, Sonnet and Haiku are one vendor. An `inherit-parent` or `auto` value never judges. With no other-vendor seat available, the judge is `opus high` and the reply says the vendor check did not run, per `harness.md`.
- `swarm workers` is the default model for every worker of **swarm** (`skills/swarm.md`) unless a race or comparison assigns another model per arm, and verification runs on it.
- `search and reading` is for read-only search and bulk reading (`subagent_type: "Explore"`): mapping an area, parsing a transcript, trace or log. Trivial mechanical edits run on `swarm workers`.

### 4. Validate

Every real value written must be in the detected set and at `xhigh` or below. A CLI seat is written only if its CLI was available in step 1. `inherit-parent` and `auto` always pass. If a chosen value is not available, stop and ask again.

### 5. Write the rule

Write `~/.claude/rules/jstack-models.md` with no front matter: the comment lines, the `# defaults: 1` line, a `# budget` line with the chosen label and the effort that label names, and one line per role, using the labels below. Overwrite the whole file so re-runs stay idempotent. Never put the role lines in `CLAUDE.md` or `AGENTS.md`, and never write into a repository.

The defaults, at `large`, are:

```
# jstack model configuration. One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the session's model (omit `model` on the Agent call). Alias entries in a panel list still count toward its fan-out.
# `codex` and `gemini` are seats run through that vendor's CLI, used only while it is signed in. See harness.md.
# defaults: 1
# budget: large (xhigh)
feature, refactoring: opus xhigh
bug-fix: opus xhigh
perf-issue: opus xhigh
hillclimb: opus xhigh
judgment and prose: opus xhigh
search and reading: sonnet medium
arena runners: opus high, codex, gemini
arena cross-judge pool: codex, gemini
swarm workers: opus high
interrogate reviewers: opus high, codex, gemini
```

Leave a CLI seat out of every list when its CLI was not available in step 1, and say so in step 6. Fable is in no default: it runs only when the person names it for a task, or after two Opus runs of the same brief failed its check, and the run says which.

### 6. Confirm

Tell the person the rule was written, its path, and that it applies to new sessions. Name any CLI seat left out and what would bring it in (installing and signing in that CLI, then running this skill again). Re-running this skill updates the file.

### 7. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof: a `verify-*` skill, the way `project.md` says to drive the app, or another existing harness. If not, offer once: "Do you want a project-local verification skill, so agents can drive the app the way a person does and prove changes work? I can generate one with **create-verification-skill**." On yes, read `skills/create-verification-skill/README.md` and follow it. On no, move on without pushing.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "Do you want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with **create-formal-verification-skill**." On yes, read `skills/create-formal-verification-skill.md` and follow it. On no, move on without pushing.

Source: adapted from pstack skills/setup-pstack, MIT; changed for jstack.
