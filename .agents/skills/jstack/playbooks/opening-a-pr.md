# Opening a PR

Use this at the end of every other playbook that changes code, once the person's word covers it.
It turns finished local commits into a PR a reviewer can read in a minute.

## The person's word

Pushing a branch and opening a PR wait for the person's word for this task ("open a PR", "push it",
"put it up"). Without the word, stop at ordered local commits, name the branch, and say what opening
the PR would publish. A word to open a PR is not a word to merge it. `project.md` may be stricter,
and in a public repository nothing in the title, body or commits describes an unfixed security gap.

1. **Work from a worktree off trunk** (`harness.md`, "Worktrees"), and keep unrelated work out of
   it. Rebase into small, landable commits, each green alone.
2. **Strip the slop before the commit:** the `simplify` skill over the diff (`harness.md`,
   "Tools"), then **no-comments** (`skills/no-comments.md`) before review. Run the gates
   `project.md` names on the committed head.
3. **Title:** `type(scope): subject`, naming a real symbol when one carries the change, or the
   repository's own commit style where `project.md` names one.
4. **Body:** a one-minute briefing under 40 lines with these `##` headings in order, dropping empty
   ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a
   reviewer would otherwise ask about), `## Blast Radius`, `## Verification`. Open `## Why` with
   the goal. Write it by **technical-writing** (`skills/technical-writing.md`) and `writing.md`. Put
   evidence logs, run histories and long tables in a file or a PR comment, and link to them from the
   body. End with the attribution lines the session gives, if any.
5. **Stack follow-ups by base branch.** A PR that builds on another is based on that PR's branch.
6. **Open it ready, never as a draft:** `gh pr create` without `--draft`, or the forge CLI
   `project.md` names. Write the body to a file and pass it with `--body-file`.
7. **Opening a PR does not start a babysit.** Watching it is **Babysit** (`playbooks/babysit.md`),
   on its own word.

**Reply:** the PR link, its title, the base branch, and what was not checked.

Source: adapted from pstack skills/poteto-mode/playbooks/opening-a-pr.md, MIT; changed for jstack.
