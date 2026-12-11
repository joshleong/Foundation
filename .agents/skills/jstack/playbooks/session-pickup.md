# Session pickup

Use this when you continue work another session or agent started: a resumed chat, a handed-off
branch, a session that ran out of context, a worker that died. You own the resume point. Read the
prior trail; do not redo it.

1. **Locate the prior trail.** A transcript in this workspace's own transcript folder (`harness.md`,
   "Transcripts"; do not glob across other workspaces' folders, which crosses workspace boundaries
   and reads private chats from unrelated projects), a resume note from **Pause safely**
   (`playbooks/pause-safely.md`), a **show-me-your-work** trail, or a pushed branch. Read the
   metadata and the last messages first, then scan back for the decision points. Parse a long
   transcript in a jstack worker and keep the reduced timeline in the main thread (**Guard the
   Context Window**, `principles/guard-the-context-window.md`). Pick each worker's model and
   reasoning level for its job (`harness.md`, "Models"); reading a transcript can run on Sonnet.
2. **Reconstruct the operational state:** the branch and worktree, what already landed (`git log`,
   `git diff` against the base), the open tasks, the decisions made, uncommitted edits or a saved
   patch. The prior trail is authoritative input. Resist the bias to re-derive it.
3. **Diff done against pending.** Compare what shipped against what was planned, name the resume
   point, and do not re-run the prior repro or redo completed work. A "let me verify from scratch"
   pass means you are treating the trail as untrustworthy when it is authoritative.
4. **Route the remaining work to the matching playbook** and pick the verdict: continue the
   execution, ship a finished recommendation, ratify or override a prior conclusion, or write a
   postmortem of a failed run. The pickup playbook ends here; the routed playbook owns the rest. Any
   word the person gave the earlier session to push, merge or land is not carried over unless the
   trail quotes it for this same task; when in doubt, it waits.
5. **Verify the inherited claims against the original goal on the real artifact** (**Prove It
   Works**, `principles/prove-it-works.md`). A passing self-report from the prior agent is not the
   proof.

**Reply:** where the prior agent stopped, what you inherited and what you redid (ideally nothing
redone), the resume point, and the outcome.

Source: adapted from pstack skills/poteto-mode/playbooks/session-pickup.md, MIT; changed for jstack.
