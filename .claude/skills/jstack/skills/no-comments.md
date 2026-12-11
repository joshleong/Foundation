# No comments

Use to strip comments before review, or when asked to "remove the comments", "de-narrate" or "kill
the workaround comments". It starts the Comment Sicko reviewer, fixes the accepted findings, and
offers encodings for constraints the comments claimed.

Start Comment Sicko. Act on accepted findings. Defer to Comment Sicko's fresh perspective.

## Scope

Use the caller's files or diff. Otherwise use the current diff against the base branch (default
`main`, or the base `project.md` names), including the working tree.

## Steps

1. **Start Comment Sicko.** Spawn an agent whose prompt begins
   `Read <absolute path>/agents/comment-sicko.md before anything else.` and then gives the scope
   (`agents/README.md` says how a reviewer role is started). Set its model and effort for the job as
   `harness.md` says. Do not restate its rules in the prompt.
2. **Inspect its report and diff.**
   - Reject application-code edits, scope escapes, exception-protected deletions, misstated
     `MUST KILL` reasons, and flags that treat kept intentional code as guilty.
   - Reshape flags on surprises in our own code stay actionable. Do not restore those comments.
   - A keep survives only with proof it is about something we cannot change.
   - Audit missed scoped lint and type-checker suppressions. Correctness or safety suppressions stay
     actionable `MUST KILL`s.
   - Restore deletions only with exact exceptions and scoped proof.
   - Before accepting thin `IMPORTANT` or `do not remove` kills or keeps, trace their symbol or run
     **why** (`skills/why.md`) on it. If a kill is ambiguous, do not restore. If a keep is refuted or
     still ambiguous, delete it.
   - Revert and rerun one rejected report with the failure named, in a fresh agent. Reject a second,
     report it open, and fail no-comments.
3. **Fix trivial accepted flags directly:** delete a dead path, drop a parameter, use the real API.
   If any fix needs a shape, run **architect** (`skills/architect.md`) once for the accepted set and
   the surrounding code. Stop at the sketch. Architect shapes; step 4 implements.
4. **Implement the smallest root-cause fix in scope.** Remove every named workaround. If the root
   cause is out of scope, land the smallest in-scope fix and report the rest open. **Fix Root
   Causes** (`principles/fix-root-causes.md`) and **Redesign from First Principles**
   (`principles/redesign-from-first-principles.md`) guide intent only. Neither authorizes widening
   the fence nor fixing instances outside it. Never bolt on symptom guards.
5. **Constraint comments** say `do not remove`, `do not change wording`, or `talk to X before
   changing`. Leave keeps about things we cannot change. Offer the cheapest in-scope type, runtime
   check, test or CI lint that would enforce the constraint (**Encode Lessons in Structure**,
   `principles/encode-lessons-in-structure.md`). Wait for the person's approval when they are present;
   an unattended run or an eval needs the caller's approval given in advance. If approved, encode,
   then delete the comment. Otherwise delete it, report the constraint open, and sketch the
   out-of-scope work.
6. **Report** the deletion count, restored comments, reruns, the architect sketch, fixes, encoding
   offers, encodings made, unenforced constraints, and other open work.

## How it fits

A code comment says why, never what (`writing.md`). **Cleanup** (`playbooks/cleanup.md`) can run it before review.
Run the gates `project.md` names after step 4: deleting a comment never changes behaviour, but the
fixes in steps 3 and 4 do.

Source: adapted from pstack skills/no-comments, MIT; changed for jstack.
