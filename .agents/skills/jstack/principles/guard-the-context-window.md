# Guard the context window

Apply when context is filling up: large outputs, long files, repeated reads, wide searches,
fan-out planning. Route bulk to subagents; keep summaries in the main thread, not raw payloads.

## Why

Context overflow degrades reasoning quality, creates compression artifacts when the session is
summarised, and halts progress. The lead's context holds the design, the review and the decisions;
every raw log, file dump and search result in it pushes those out.

## The pattern

- **Size phases and cap scope.** Limit the files per phase, set turn budgets, and account for what
  each mechanism costs: a full test log, a long file read whole, a screenshot, a subagent's report.
- **Route bulk to subagents.** A read across many files, a wide search, a log to sift: give it to a
  read-only subagent and keep its conclusion. `harness.md` names which agent type and model does
  read-only search.
- **Keep summaries, not payloads.** A subagent returns findings with paths and line numbers; long
  output goes to a file and the report gives the path.
- **Read only the part you need.** When you know which lines matter, read those lines.
- **Point, do not paste.** A brief names file paths for the worker to read instead of inlining their
  contents.

## The cost on the other side

A subagent costs more than it looks: it knows only its brief, and you see only its summary. Do the
work yourself when it is a handful of tool calls or a lookup whose target you already know.
Delegate when the reading is wide and only the conclusion matters. Say how many agents you started.

Related: **swarm** (`skills/swarm.md`), **how** (`skills/how.md`).

Source: adapted from pstack skills/principle-guard-the-context-window, MIT; changed for jstack.
