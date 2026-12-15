# Separate before serializing shared state

Apply when concurrent actors might write to the same file, branch, key, checkout or state object.
Eliminate the sharing first; serialize structurally only when one shared writer is a real
invariant.

## The rule

When concurrent actors might write the same file, branch, key or object, first ask whether they
need one shared object or are publishing independent facts. Default to giving each actor its own
file, key, branch, worktree or state directory, and merge only where the state is read. Two workers
writing their own field into one `state.json` is still shared mutation.

Only when one shared write target is a real invariant, serialize access structurally: a lockfile,
a single writer, sequential phases, compare-and-swap. Instructions are not concurrency control, and
"we need a lock" is a smell to check first.

## Agents and sessions are concurrent actors

Several sessions and agents often work in one repository at once. Most lost days in our projects
came from this: commits made twice, one session committing another's files, uncommitted lines
taken back, dozens of "checkpoint" commits in a day.

- Each agent or session works in its own worktree or branch, never the checkout another session is
  editing.
- Stage by path. Files you did not change stay unstaged and untouched, even when they show as
  modified.
- Each worker gets its own output folder, its own scratch folder, its own ports and its own data
  folder (**swarm**, `skills/swarm.md`; **arena**, `skills/arena.md`).
- Generated and shared files (a graph, generated types, a project log, a board) are written once,
  at the end, by the lead.
- One heavy run at a time on a machine (a build, a test suite, a capture, a solve) is a real
  invariant: take the lock `project.md` names, if it names one.

Source: adapted from pstack skills/principle-separate-before-serializing-shared-state, MIT, with jstack 1.0's parallel-work rules; changed for jstack.
