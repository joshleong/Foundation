# A Huddle in a shared Grid

On `78a28467`, two separate browser clients opened the same Grid on two Rust server processes. Both saw the same Huddle. The first client's request to `POST /api/ws-ticket` for that card returned HTTP 400. The camera preview vanished and [the card reported a connection error](before.png).

With the change, each signed-in user received a single-use ticket. An observer could watch before joining. [Both clients played video and received a live audio track](both.png). Closing the host socket forced a new one. Both clients received media again, [a note appeared on the other Grid](notes.png) and [the pinned portal returned](portal.png). Leaving on both devices cleared the live card. The original client also joined calls against the updated server. Automatic reconnect requires the updated client.

The browser runs used test cameras and audio on one computer. The screenshots contain disposable accounts. These checks do not cover two physical networks, TURN or a production Vercel timeout.

## Reproduce

1. Run `npm install` and `npx playwright install chromium`. In `apps/chatserver`, run `cargo build --locked --bin chatform`.
2. Run two copies of `target/debug/chatform`. Give both the same disposable local Postgres `DATABASE_URL`, `CHATFORM_ALLOWLIST=@normal.dev`, `CHATFORM_DEV_LOGIN=1`, `CHATFORM_CORS_ORIGINS=http://localhost:26741` and `FOUNDATION_ICE_SERVERS=[]`. Use `CHATFORM_PORT=26555` and `CHATFORM_PUBLIC_URL=http://127.0.0.1:26555` on one. Use port 26556 for both variables on the other.
3. In `apps/client`, set `FOUNDATION_SERVER_URL=http://127.0.0.1:26555` and run `npm run dev -- --port 26741 --strictPort`.
4. From the repository root, run `node apps/chatserver/tests/grid-huddle-browser.mjs`. Set `HUDDLE_EVIDENCE` to an output directory to capture screenshots.

## Checks

- `npm run check` passed with 1,898 tests, 8 skipped, typecheck and security checks. The initial baseline run under load timed out on browser shutdown and failed a local huddle cleanup assertion. Both passed on the clean rerun.
- `cargo test --locked -- --test-threads=3` with `CHATSERVER_TEST_ADMIN_URL` and `CHATSERVER_TEST_REQUIRE_DB=1` passed all 49 database integration tests. They include two clients under one account, one-device sign-out, revoked access, removed cards, large offers, cross-room isolation and live note cleanup. The final `cargo test --locked --lib` passed all 42 unit tests.
- `npm run plan:check` passed. The Grid meetings card is in Review.
