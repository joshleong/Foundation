# No prose

Use to audit the unstructured text agents read in a repository, replace every rule that can be enforced with code, types, lints or tests, and keep only the prose that proves its value under a blinded ablation: `/jstack no-prose <dir or repo>`. **correct** (`skills/correct.md`) starts from repeated mistakes; this skill starts from the docs, top down.

Audit unstructured agent-facing text in scope, replace enforceable rules with executable code, types, lints, or tests, and keep only prose that proves its value under blinded ablation.

Scope defaults to the repository root, or to the directories and files the person names.

## 1. Inventory and classify

List every unstructured agent-facing file in scope, including `CLAUDE.md` and `AGENTS.md` at every level, `.claude/rules/**`, `.claude/skills/**` (except the installed jstack copy, below), `.claude/agents/**`, any `.cursor/rules/**` or `.cursor/skills/**` the repository still carries, and architecture, spec and design docs that agents are told to read. For multi-file audits, record each file's byte size and the total bytes before and after edits. Classify each individual claim, not just whole files, as one of: restates code or types; mechanically enforceable; irreducible judgment call.

The installed jstack folder (`.claude/skills/jstack/`) is not edited here: it is overwritten by the next install. A finding about it goes to the jstack source as a proposal, the way **reflect** (`skills/reflect.md`) routes it. `project.md` is in scope, since it is the repository's own adapter, but it is changed in the jstack source too (`projects/<app>.md`), where `project.md` says the source lives.

## 2. Enforce first and delete dead prose

Apply **Encode Lessons in Structure** (`principles/encode-lessons-in-structure.md`) before ablating any prose.

1. Delete claims that restate code, types, package scripts, or rules an existing linter or compiler check already enforces.
2. Convert remaining mechanically enforceable claims in scope into types, typed APIs, lints whose error messages name the replacement, or tests. Verify each new check fails on a real violation, then delete the replaced prose completely. Never leave duplicate prose beside the check.
3. Never delete an operational, runtime, or security rule based on a speculative sketch for code you did not inspect or edit. Keep operational, risk, and policy guardrails until real enforcing code exists and passes verification. A repository's invariants (who may write, what needs a person, what is never logged) are such guardrails: they stay in prose until a test holds each one, and they stay listed even then if the rules document keeps them as the index of its tests.
4. Shrink always-on root files such as `CLAUDE.md` and `AGENTS.md` to concise survivors that checks cannot catch. Keep task-specific judgment calls in on-demand skills or path-scoped files instead of moving them into always-on root files.

If zero prose survives step 2, or if you are reviewing a single short file whose only survivors are concise unencodable operational or policy guardrails, stop here and reply concisely without adding an ablation section or byte-count ceremony. When the person only asked for an audit and you pruned files across multiple docs, close with a brief next-step pointer to step 3 for the surviving prose instead of padding the reply with an unrun plan.

## 3. Run a blinded ablation eval on surviving prose

Follow the **Eval** playbook (`playbooks/eval.md`) for blinding and grading hygiene whenever surviving prose remains to justify.

1. Pick 1 or 2 representative real tasks from the repository, each with an objective rubric and automated stress or probe tests.
2. Pre-register the prune rule before running any arm. For example, drop the larger text set unless its median beats the smaller set by at least 2 points with no probe regressions.
3. Run 3 fresh isolated replicates per condition on clean commits that differ only in the text under test. In Claude Code each replicate is its own `Agent` run with `isolation: "worktree"`, started from the condition's commit, with a brief that names only the task:
   - Condition A has the full current instructions and skills.
   - Condition B has domain-only instructions.
   - Condition C has minimal root instructions only, with zero skills and zero extra docs.

   A worktree agent still loads the user-level `~/.claude/CLAUDE.md`, `~/.claude/rules/` and user skills. Note what those hold; if they could carry the text under test, the conditions are not blind, and the report says so.
4. Audit every run's raw transcript for actual file opens and leaks: each agent's transcript is in `~/.claude/projects/<slug>/<session-id>/subagents/` (see **recall**, `skills/recall.md`). Distinguish files the agent actually opened from files merely loaded into its context at start, and flag any cross-condition read of git history, sibling branches, or other runs.
5. Grade blinded diffs and built artifacts only. Strip branch names, commit SHAs, and agent notes before grading. Score with automated probe tests plus a separate judge model from another vendor, counterbalancing order for pairwise comparisons. The other-vendor judge is a Codex or Gemini CLI seat when that CLI is signed in (`harness.md`); without one, the judge is a fresh Opus run with no view of the conditions, and the report says the judge was same-vendor.

## 4. Report, prune by the rule, and encode failures

1. Report the scorecard across conditions A, B, and C with medians, replicate spreads, probe pass rates, and byte sizes before and after.
2. List every doc and skill that was never opened, every leak or blinding defect found in transcripts or artifacts, and every case where extra text helped or hurt.
3. Delete every doc, rule, or skill that fails the pre-registered prune rule. Never rationalise keeping prose that missed the bar. Deleting a tracked file is reversible in git and proceeds; the person's word is still needed before a push.
4. Convert every recurring failure mode seen across replicates into a test, type, or lint instead of adding new prose.

Source: adapted from pstack skills/no-prose, MIT; changed for jstack.
