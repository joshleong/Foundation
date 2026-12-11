# Investigation

Use this when the person asks how something works, why it is the way it is, or which of several
options to take, and wants an answer rather than a change. You own the answer. Plan, route, write.

An investigation is read-only. It produces a cited explanation or a recommendation, not a code
change.

1. **Trace the code the question is about.** Read it end to end; do not answer from memory or from
   file names. For a question about motivation ("why is it like this", "when did this start"), also
   route through **why** (`skills/why.md`) for the history.
2. **Keep the throughput plan to one line:** `throughput plan: n/a, read-only investigation`.
3. **Produce the output.** For an explanation: Overview, Key concepts, How it works, Where things
   live, Gotchas, each claim cited to a file and line. For a decision between alternatives: a
   recommendation with a table of the tradeoffs.
4. **Edit the reply** with **unslop** (`skills/unslop.md`) and `writing.md`.

No PR, no babysit, and no **architect** (`skills/architect.md`) unless the investigation comes
before a code change. If it does, hand back to the person and route to **Bug fix**
(`playbooks/bug-fix.md`) or **Feature** (`playbooks/feature.md`).

**Reply:** the investigation output. For an "are we sure?" question, give your real judgment with
its reasons. Push back if the premise is wrong (`SKILL.md`, Autonomy: no is an acceptable answer).

Source: adapted from pstack skills/poteto-mode/playbooks/investigation.md, MIT; changed for jstack.
