# A shared Grid on a second device

These checks used synthetic accounts and content in disposable PostgreSQL and SQLite databases on this computer. The shared server ran on port 18774 and the client on 18775. No production server, packaged app, Google login, microphone, camera or real Grid was involved.

## What the second person saw

Ada added a fan shroud note with a **3 mm** clearance, saved a two-line Huddle and changed the clearance to **5 mm**. The open timeline received the change without reopening. Kai signed in from a new browser profile. Each could see the live 5 mm note, scrub back to 3 mm while the live document stayed at 5 mm, return to now and open the saved Huddle. The meeting showed only the two lines saved for this Grid.

| View | Day, Ada | Night, Kai |
| --- | --- | --- |
| Design sample | [Day](design-day.png) | [Night](design-night.png) |
| Current Grid | [Day](live-day.png) | [Night](live-night.png) |
| Earlier clearance | [Day](rewound-day.png) | [Night](rewound-night.png) |
| Saved Huddle | [Day](huddle-day.png) | [Night](huddle-night.png) |

## What survived a disconnect

Ada lost the network and the socket. A second editor changed the Grid while Ada edited her cached copy. The test compared both documents, a server export and a [fresh account](reconnected.png). Both writers' independent fields and text survived, the shared title won the collision, and the server deletion stayed deleted. The unit tests also cover a restart, a dropped upload or acknowledgment and a deletion that changes no Yjs clock.

## Transfer and access checks

- The seed test used a disposable local SQLite database, its write-ahead log and seven files. An earlier image was available during replay after its card changed. An incomplete upload left neither the Grid nor a readable partial file. A missing file, a bad checksum, a different owner or a mismatched history stopped the transfer. Exact retries were safe. Changed content did not overwrite an existing Grid.
- All 54 tests in the Rust Grid integration suite passed against PostgreSQL. Compaction retained all 61 edits. Repeating a socket update produced one replay step with the server corrections already in place. Removing a member denied both history endpoints.
- An import is a one-time move to a new destination. The source stays untouched. The [transfer guide](../../shared-grids.md) lists limits and the checks still needed before a real migration.

## Repository checks

`npm run check` passed with 2,077 tests, eight skips, typechecking and the security check. The plan checker and 13 plan tests passed after linking [#404](https://github.com/joshleong/Foundation/issues/404).

All 14 Playwright cases across `device-timeline`, `objects-together`, `together` and `timeline-live` passed against the full Foundation server across the runs. The first run exposed two stale assertions in `timeline-live` on main. The test now measures the card position before and after dragging, opens the formatting row when folded and checks the inset header against the current design. Both timeline cases passed on rerun.

## Reproduce

From the repository root, use local dev login with the synthetic accounts and ports described in [the Grid guide](../../shared-grids.md). Set `GRID_HISTORY_SHOTS` to a fresh evidence directory for browser captures. The Rust tests require a disposable database admin URL in `CHATSERVER_TEST_ADMIN_URL` and `CHATSERVER_TEST_REQUIRE_DB=1`.

```sh
cargo test --locked --manifest-path apps/chatserver/Cargo.toml --test grids -- --test-threads=1
node apps/chatserver/tests/seed.mjs
node apps/chatserver/tests/grid-history.mjs
node apps/chatserver/tests/grid-reconnect.mjs
node --import tsx --test apps/client/test/reconnect.test.ts apps/client/test/shared-grid-timeline.test.ts
```
