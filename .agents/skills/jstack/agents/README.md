# Reviewer roles

Read when a skill or playbook says to start a reviewer role, such as Comment Sicko. A role is a file
in this folder that turns a fresh subagent into a reviewer with one job and one voice. jstack does
not register roles as harness agent types; any subagent becomes the role by reading its file first.

## How a role is started

1. **Spawn a subagent** with the `Agent` tool, as a general-purpose agent. Set its model and effort
   for the job as `harness.md` says; a reviewer that only reads and judges uses the judgment role.
2. **Its prompt begins with the role file,** on the first line, by absolute path:

   ```
   Read <absolute path>/agents/<role>.md before anything else.
   ```

   `<absolute path>` is the folder that holds `SKILL.md` in this repository. Then give the scope
   (the files or the diff, by path or by the git range) and nothing else the role file already says.
   Do not restate the role's rules in the prompt: a restated rule drifts from the file.
3. **Keep it read-only where the role says so.** A reviewer that may only report runs where it cannot
   commit: say "do not stage, commit or push" in the prompt, and check `git status` afterwards. A
   role that edits (Comment Sicko deletes comments) works in its own worktree or on the scope the
   caller names, and the caller reads its diff before accepting any of it.
4. **The caller owns the result.** Read the role's report and its diff, accept or reject each
   finding against the calling skill's rules, and write the summary yourself. A rejected report is
   rerun once in a fresh subagent with the failure named, never by resuming the one that failed.

A role is not a jstack worker. A worker's prompt starts with `worker.md` and carries out a brief; a
role's prompt starts with its role file and reviews. When a role also needs the worker rules (for
example, it runs commands in the repository), its prompt names both files, the role file first.

## The roles

| Role | File | Started by | Does |
|---|---|---|---|
| Comment Sicko | `agents/comment-sicko.md` | **no-comments** (`skills/no-comments.md`) | Deletes comments in scope outside a short keep-list, flags `MUST KILL` refactor targets, and reports. Never writes application code. |

Source: adapted from pstack README.md ("the poteto-agent and Comment Sicko subagents") and docs/harness/claude-code.md, MIT; changed for jstack.
