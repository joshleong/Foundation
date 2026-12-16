# Starting on another computer

## Fresh checkout

On Windows with Node 24.16.0 and npm 11.13.0, a new checkout from GitHub at `db50ce1c` used the sparse patterns in the [setup instructions](../../../README.md#run-it-locally). It excluded `docs/evidence/` and used no files from a running Foundation profile. `npm ci --prefer-offline --no-audit --no-fund` installed 316 packages. The lockfile is unchanged by the merge. `npm run dev` on isolated ports 17341 and 17342 returned a successful health response through the client. Chromium reached Google sign-in without a page error or a live login.

A depth-one clone failed the change-log assertion that asks for three entries. Fetching more history restored all five terminal and history tests. With the full 870 commits from that base, the partial clone's Git pack was 58.56 MiB. The documented checkout keeps the history from the beginning.

## Combined changes

- Checked the merged code in the separate checkout. All 68 tests across the nine changed server test files passed, including the history file on retry. The workspace type checks passed.
- Chromium ran [localhost sign-in](../../../apps/client/e2e/localhost-chat.spec.ts) and [Vision](../../../apps/client/e2e/vision-native.spec.ts) with stand-ins on isolated ports. All three cases passed. Direct Google sign-in restored ChatForm once and kept a meeting link first. Team ChatForm opened Meetings with the same account. Vision published only the selected list. A simulated lost CAD response reused the request ID on retry and a new import received a different ID.
- Checked the Vision specimens on `#/design/machines` before the live card, in [day](systems-day.png) and [night](systems-night.png). The browser harness waited for the client’s health endpoint, allowing extra startup time on the loaded host. No repository timing limits were changed for the handoff.
- The Chromium rendering comparison for [#387](https://github.com/joshleong/Foundation/pull/387) retained six of six section hits and 0.0022 CSS pixels of maximum error. Avatar alignment improved by 4 pixels and the server panel cleared Settings. Forcing the WebKit code path in Chromium missed the one-pixel tolerance at 1.122 pixels. The native Mac run is documented separately in [the rendering evidence](../2026-12-07_webkit-frames/README.md). This Windows check did not exercise a Mac GPU, the packaged app, live Google authorization or the hosted Postgres service.

## Scope of the merge

The WebKit changes, Vision preview, account approvals and localhost sign-in retain their branch history. The Docker Hub permission check and ten audit entries were recovered separately to preserve today's public-link policy. The older Creation connector stays on its existing branch pending the Creation boards endpoint and pairing support. Local profiles, uploads and credentials are excluded.
