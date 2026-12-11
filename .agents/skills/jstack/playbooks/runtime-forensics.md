# Runtime forensics

Use this when a live process misbehaves (it spins, leaks, stalls or glitches) and the cause must be
found by instrumenting it while it runs. You own the diagnosis. Instrument the live process; do not
theorize from source. The deliverable is a cited diagnosis, not a fix. When the capture already
exists and the process is gone, use **Trace forensics** (`playbooks/trace-forensics.md`).

1. **Capture the live signal** on the matching surface, driven the way `project.md` says to drive
   the app: a CPU profile for a spinning process, a heap snapshot for a leak, a DevTools protocol
   (CDP) trace for a visual glitch. A real artifact, not a guess.
2. **Reduce the artifact to the smoking gun:** the function on the hot path, the retainer chain
   from the leaked object to a GC root, the loop firing without input. Parse a large artifact in a
   jstack worker (**Guard the Context Window**, `principles/guard-the-context-window.md`) and keep
   the reduced finding in the main thread. Pick each worker's model and reasoning level for its job
   (`harness.md`, "Models"); a parse with no judgment in it can run on Sonnet.
3. **Prove the mechanism before believing it.** Inject instrumentation with a CDP eval on the
   running process, or hot-fix the live code without reloading, to confirm the hypothesis cheaply.
4. **Map the finding back to source:** the file, the symbol, the line that allocates or schedules.
5. **Keep the throughput plan to one line:** `throughput plan: n/a, read-only forensics`.

**Reply:** the signal captured, the reduced finding, how you proved the mechanism, the source
location and the artifact paths. No fix unless asked. Hand back to **Bug fix**
(`playbooks/bug-fix.md`) or **Perf issue** (`playbooks/perf-issue.md`) once the cause is known.

Source: adapted from pstack skills/poteto-mode/playbooks/runtime-forensics.md, MIT; changed for jstack.
