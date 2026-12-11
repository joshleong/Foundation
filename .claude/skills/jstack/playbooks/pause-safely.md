# Pause safely

Use this only when the person says to pause or stop for now, or when the context is about to be
compacted and the work must survive it. You own a clean stop: leave a checkpoint a cold-start agent
can resume from. This is explicit only. On "keep going", "going to bed, keep going" or "don't stop",
do not pause; that is **Autonomous run** (`playbooks/autonomous-run.md`).

1. **Stop at a safe boundary.** Finish the current atomic step or back out of it. Start nothing new,
   and stop any workers you started (`harness.md`, "Stopping a worker"), recording where each one
   was.
2. **Take no outward action to pause.** No PR and no push unless you already had one out and the
   person's word covered it.
3. **Make the work durable.** Nothing is lost, and nothing half-done enters history as if it were
   finished (`SKILL.md`: a commit is a finished, checked unit). Leave the edits in your own worktree
   or branch, never in a shared checkout, and save them beside the resume note as a patch
   (`git diff --binary HEAD > <folder>/<slug>.patch`), with any untracked files listed by path. If
   `project.md` allows a pause commit on a private branch, make one `wip:` commit there instead; it
   is never pushed or merged as it stands, and the resume folds it into a finished commit. If the
   tree is broken, say so in one line of the note (and of the commit body, if there is one).
4. **Write the resume note off-context.** Capture the intent, what you were doing, the progress and
   what is verified, the current state, the next steps, the key files and the gotchas. Write it to
   a file in the session's scratchpad, or where `project.md` keeps resume notes (`harness.md`,
   "Scratch and notes"), named for the work, for example `<slug>-resume.md`. If a
   **show-me-your-work** (`skills/show-me-your-work/README.md`) trail exists, point at it instead of
   copying it.

**Reply:** where you are in the loop, what is on disk and what was still only in your head (paths,
no diff dumps), the patch or commit you made and whether the tree is clean, and the first action on
resume. This is a pause, not a final report.

Source: adapted from pstack skills/poteto-mode/playbooks/pause-safely.md, MIT; changed for jstack.
