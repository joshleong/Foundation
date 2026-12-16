# Active Grids on Today

[Day](today-day.jpg), [night](today-night.jpg) and [narrow](narrow.jpg) show a local shared Grid with two invited helpers and one joined device. The [day](design-day.png) and [night](design-night.png) design specimens use two sample rows at 2×.

On a disposable Postgres database and local Rust server, two signed-in Chromium clients opened different Grids. The first started a Huddle and invited Sage and Piper. The second opened Today, focused the active Grid row and pressed Enter. The destination opened the right Huddle with all three seats. When the last sender left, Today cleared the row on its next refresh.

Run `cargo test --locked --test grids active_grids` in `apps/chatserver` with `CHATSERVER_TEST_REQUIRE_DB=1` and the test Postgres configured. Both cases passed. They cover independent server instances, signed-out denial, membership, archives, stale leases, old Grid copies and watchers.

Active means a Huddle with a current sending seat. Watching a preview or adding a Council seat alone does not count. Today checks once every 15 seconds while visible.
