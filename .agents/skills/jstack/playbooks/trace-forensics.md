# Trace forensics

Use this when the capture already exists (a `.cpuprofile`, a `.json.gz` trace, a heap snapshot, a
spindump, a crash dump, a performance trace someone attached) and the question is what it shows.
You own the diagnosis from the artifact. It is distinct from **Runtime forensics**
(`playbooks/runtime-forensics.md`), which instruments the live process. Here the artifact is a
fixed dataset: read it, do not re-run it. Keep the tooling generic: a DevTools or trace parser for
a cpuprofile and `.json.gz`, a text editor for a spindump, your heap tooling for a heap snapshot.

1. **Identify the format and load it with the right tool.** Parse a large artifact in a jstack
   worker (**Guard the Context Window**, `principles/guard-the-context-window.md`) and keep the
   reduced finding in the main thread. Pick each worker's model and reasoning level for its job
   (`harness.md`, "Models").
2. **Transform the raw artifact into a form you can query.** Dump the trace or heap snapshot into
   sqlite, one row per sample, frame or node. Reach the queryable shape before you read.
3. **Narrow to the cause.** Query for the frames that hold the most time and walk the call tree to
   the hot path. For a leak, follow the retainer chain from the leaked object to a GC root. For a
   spindump, find the thread stuck on the CPU or blocked, and its wait reason.
4. **Attribute to source.** Map the hot frame to file, symbol and line through the artifact's own
   symbols. A frame with no source mapping is not yet a diagnosis. Resolve the symbols, or say
   plainly that the artifact does not carry them.
5. **Confirm with a paired capture if you have one.** Diff the before and after artifacts.
   Otherwise, mark the finding as the strongest hypothesis the artifact supports, not a confirmed
   cause.
6. **Hand back a cited diagnosis,** with no fix unless asked. Route to **Bug fix**
   (`playbooks/bug-fix.md`) or **Perf issue** (`playbooks/perf-issue.md`) once the cause is known.
   Keep the throughput plan to one line: `throughput plan: n/a, read-only forensics`.

**Reply:** the artifact and its format, the reduced finding, the source location, the artifact
paths, and whether a paired capture confirmed it.

Source: adapted from pstack skills/poteto-mode/playbooks/trace-forensics.md, MIT; changed for jstack.
