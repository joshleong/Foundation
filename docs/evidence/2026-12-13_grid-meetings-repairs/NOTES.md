# Grid meeting server repairs

2026-12-13, grid-meetings worktree. All runtime and calendar checks use synthetic data and stand-ins.

| Slice | Regression test |
| --- | --- |
| 0 | viewer-reach.test.ts: a viewer's agent token is refused every write tool, with the view-only answer |
| 0(b) | chatagents.test.ts: T3: its agents are listed honestly, answer through one thread per channel, and only a person sends a turn |
| 1 | meeting-history.test.ts: private huddle transcripts reach members only through tools and archive |
| 2 | meeting-participation.test.ts: grid huddle sending and transcript lines require a person's own writer session |
| 3 | meetings.test.ts: meeting requests survive concurrent retries and a fresh process with one draft revision |
| 4 | meeting-spoken.test.ts: each API kind's spoken tool injection; Claude Code/T3 refusal; scripted runtime without tools |
| 5 | meetings.test.ts: a lost calendar create response reconciles a matching event without another insert |

Final affected-server run: 47 tests passed, zero failed or skipped (viewer-reach, huddle, chathuddle, meeting-history, meeting-participation, meetings, meeting-spoken and replay). ChatForm agent assertions, including the reported T3 test, also passed in a separate run, but that worker stalls during cleanup in this sandbox.

Slices 1-5 each failed before the production fix and passed afterward. The vendor and scripted spoken paths already passed; the Anthropic paths failed before the fix. The calendar stub accepts one insert, loses its response, then returns 409. Reconciliation refuses each changed summary, start, end and attendee list, and confirms the matching event without a second insert. The scheduling test starts a fresh Node process against the same SQLite database.

The reported T3 missing-row error did not reproduce in the baseline or the final focused run. Its test and production thread lifecycle are unchanged. No speculative T3 fix was made.

Environment: PowerShell blocks npm.ps1, so commands use npm.cmd. tsx's Windows account lookup fails with uv_os_get_passwd ENOMEM in the sandbox. Checks use an uncommitted preload that supplies process.geteuid to let tsx choose its temporary cache directory. The application authorization code is unchanged by that preload.

Full-suite attempt: npm.cmd test -- -- --test-concurrency=2. The client crowded-board performance check failed; the server Claude Code silence check failed after about 62 seconds, then the process-cleanup tests stopped producing output. This is not a green full-suite result. No timeouts or assertions in those tests were changed.

Typecheck, check:security and plan:check passed. Browser access failed with "The browser access host is unavailable". The isolated dev preview started at ports 18430/18431 and was stopped; no browser image or e2e evidence was obtained. Real cameras, microphones, calendar delivery, multi-network calls and the packaged app remain unverified.

Git could not create the worktree index lock under the shared checkout's Git metadata. No commit, push or plan:push was made. Six ordered patches and proposed commit messages are preserved in .private/ for local review; those scratch files must not be committed.
