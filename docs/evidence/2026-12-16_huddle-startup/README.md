# Joining a Huddle while another server starts

## What failed

We delayed the Postgres listener on a new instance while a second instance was already hosting a Huddle. The host offered video as soon as it saw the joining participant. Before the fix, the new instance announced the seat immediately. That one-off offer was lost. The socket stayed open and the test timed out with `waiting for signal, closed: false`. In a second test the new instance accepted a handoff while it could not receive signals.

A separate database test held the same two row locks as a live Huddle. Starting another instance with an identical schema timed out after two seconds. Repeating an `ALTER TABLE` for an existing column still needed a table lock.

These are two reproducible startup problems. We could not establish the cause of the database pool timeout observed during an earlier deployment.

## Regression checks

Use disposable Postgres only. Set `CHATSERVER_TEST_ADMIN_URL` to its local admin URL and `CHATSERVER_TEST_REQUIRE_DB=1`. Run from `apps/chatserver`.

| Command | Verified behavior |
| --- | --- |
| `cargo test --locked --test grids cold_start` | A delayed listener receives the first remote offer. The candidate returns to the correct peer. A stalled handoff closes with retry code 1013 while the original socket still sends notes. A canceled handoff leaves that socket alone. Signing out during the wait denies entry. |
| `cargo test --locked --test flow migration_` | Two workers upgrade one legacy room and preserve its transcript. A repeat start finishes while the live transaction is open. A failed schema change rolls back its receipt and the next attempt succeeds. |
| `node --test tests/ignore-build.test.mjs` | Desktop, local voice and documentation changes can skip a server build. A missed server change, a rename, a configuration edit, a preview, an empty diff, a mismatched commit and missing history all build. |

The Git check also ran locally against temporary repositories using the changed filenames from three recent commits. The two desktop changes with browser tests (`89fd8bd1` and `db50ce1c`) skipped. The server change (`f9932fa2`) built. The command needs the previous successful deployment’s commit available in Git. Its first real production skip still needs observation.

## Browser check

Two Chromium clients used separate sign-ins to the same disposable account, synthetic cameras and microphones, two local Rust servers and a shared test database. For the second client, the test routed only its Huddle sockets to two additional loopback instances of the same Rust router with the Vercel setting enabled and development sign-in disabled. Each instance delayed starting its real listener for 950 ms from the first Huddle request. The first watch-only welcome arrived after 993 ms and the first participant welcome after 1,014 ms. The second client could see the camera before joining. Audio and video flowed in both directions after joining. The second device started muted and Listen worked.

After five minutes of wall time and a forced signaling disconnect, the peer IDs matched and the existing audio and video streams were still playing. The pinned portal was still receiving frames. Notes reached the second client. A third window opened the saved exchange on the timeline. Starting a new call and saving it retained both entries.

The ordinary browser scenario uses `HUDDLE_SAME_ACCOUNT=1 HUDDLE_REAL_TIME=1 HUDDLE_TODAY=1 node tests/grid-huddle-browser.mjs` with the local servers described in the test. The added delayed workers were local test fixtures. The committed Rust regression tests inject the delay directly.
