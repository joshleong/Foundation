# Worktree cleanup

Use this when the disk is filling or the worktree list has grown: agent worktrees, swarm and arena
trees, old feature checkouts, simulators and caches. This is the one playbook that deletes the
person's state with no code review to catch a slip, so the gates below are the review.

## The person's word

Removing anything waits for the person's word for this cleanup ("clean up the worktrees", "free
some disk"). That word covers the confirmed set from step 4: clean, merged and not in use. A
worktree with uncommitted work, one in use, and any cache the person has not named each need their
own yes, with what will be lost and that it cannot be undone. The audit itself (steps 1 to 3) reads
only and needs no word. `project.md` may be stricter.

1. **Snapshot and audit.** Record the free space first (`df -h /` on macOS and Linux; on Windows
   `df -h /c` in Git Bash, or `Get-PSDrive C` in PowerShell). Then run the worktree audit
   (`harness.md`, "Worktree audit"; **Build the Lever**, `principles/build-the-lever.md`). Pass the
   PR base (`-b origin/<branch>`) when PRs target a branch other than the remote's default, because
   without it `MERGED` is checked against `origin/HEAD`. The audit reads paths from
   `git worktree list`, never hand-typed ones, since a hand-typed `myrepo-worktrees/x` misses one
   that lives at `<repo>/.claude/worktrees/agent-<id>` (**Encode Lessons in Structure**,
   `principles/encode-lessons-in-structure.md`). It classifies each worktree by size, age, merge
   state, uncommitted work, PR state and the newest chat that touched it, then suggests a bucket.
   The transcript scan is slow, so run it in the background.
2. **The bucket is advice, not permission.** The pinned and active chats are the real artifact
   (**Prove It Works**, `principles/prove-it-works.md`). Get that set from the person or the
   session list and cross-check every candidate. An audit has marked `safe` a worktree the person
   had pinned, so the pinned set wins. A worktree `git worktree list` shows as `locked` is held by a
   running agent or a person: it is in use.
3. **Verify use before deleting.** For every `verify-recent-chat` row, or anything you doubt, fan out
   jstack workers to read the transcripts and report whether the chat is pinned or ongoing and which
   worktrees it touches (**Guard the Context Window**, `principles/guard-the-context-window.md`;
   transcripts are bulk). A pinned chat spawns arena and repro trees into sibling worktrees through
   background agents, and those are in use even when their names never appear in the session list.
   Pick each worker's model for the job (`harness.md`, "Models"); this reading runs on Sonnet.
4. **Pause on irreversible loss.** `wip:N` is N tracked uncommitted edits: show the diff and get a
   decision first, since removing a clean worktree is recoverable from its branch but uncommitted
   work is gone. `scratch:N` is untracked throwaway, safe to drop, but name the files. Clean, merged
   and not in use proceeds on the person's word for the cleanup. `wip` and in-use pause.
5. **Prune the confirmed set.** For each path, `git worktree remove --force <path>`. If the folder
   survives on ignored build artifacts, delete it (`rm -rf <path>`), then `git worktree prune`.
   Branch refs survive, so no commits are lost. Confirm with the free-space command and list again.
6. **Simulators and other reclaimers,** each named to the person before it is cleared, and only
   caches the person has not said to keep:
   - macOS simulators are usually the next biggest win: `xcrun simctl --set testing delete all`
     (XCTestDevices clones), `xcrun simctl delete unavailable`, and `xcrun simctl runtime list` then
     `xcrun simctl runtime delete <id>` for old runtimes. Then Xcode's `DerivedData` and
     `iOS DeviceSupport`.
   - Editor state: an editor's backup and snapshot folders under its application-support folder,
     where a snapshot root named for a folder opened as a workspace can balloon.
   - Package and build caches: npm, pnpm, yarn, uv, Homebrew, Cargo `target` folders in removed or
     idle checkouts, Android emulator images.
   - On Windows, the same kinds live under `%LOCALAPPDATA%` and `%APPDATA%`.

**Reply:** the free space before and after with the space reclaimed, the worktrees pruned, and a
one-line reason for each one held back (in use by which chat, or uncommitted work).

Source: adapted from pstack skills/poteto-mode/playbooks/worktree-cleanup.md, MIT; changed for jstack.
