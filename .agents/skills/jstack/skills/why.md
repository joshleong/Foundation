# Why

Use for "why does X work this way", "why did we pick Y", design rationale, regressions,
postmortems, and data-backed thresholds. It returns a cited reading of the decisions and tradeoffs
behind the code. For runtime behaviour ("how does it work"), use **how** (`skills/how.md`).

## The rule

Answer from the record, not the code. Read the commits and PR discussions that introduced the target
and each later change, and other sources if that trail is thin. Cite what the authors wrote, mark
your own inferences as inferences, and say what the record does not answer.

## Where the record is

1. **The commits.** Find the change that introduced the target and every later change to it: a
   history search for the symbol or the string (`git log -S`, `git log -G`), `git log --follow` on
   the file, and `git blame` on the lines in question, walking past formatting-only commits.
2. **The PR and its review.** The forge's PR for each of those commits: its description, review
   threads and linked issues, read with the forge CLI `harness.md` names.
3. **The project's own records.** The design document, decision records, the board or tracker, the
   evidence folders and the project log `project.md` names. A dated, quoted decision from the person
   outranks a commit message.
4. **Other sources when the trail is thin:** the library's changelog or issue that forced the
   choice, a linked RFC, a benchmark kept in the repository.

## The answer

- What the record says, with each claim cited: commit id, PR number and comment, document and
  section.
- Your inferences, each marked "inferred" and with what it rests on.
- What the record does not answer. "The record does not say why 250 ms was chosen" is a finding.
- If the original reason no longer holds (the library was replaced, the threshold's data is gone),
  say so: the person may be deciding whether to change it.

Source: adapted from pstack skills/why, MIT; changed for jstack.
