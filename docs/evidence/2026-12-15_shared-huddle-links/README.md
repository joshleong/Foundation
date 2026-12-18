# Share a Grid Huddle

Chromium used a disposable local database, two local Rust servers, a Vite client and simulated media. The screens use design fixtures. No guest received an invitation. No external calendar was opened.

- **Preview** shows the existing ChatForm design specimen in day and night. Its sample buttons are disabled. The layout fit widths of 260, 400 and 560 CSS pixels without horizontal scrolling.
- **Settings** shows the shared server's calendar explanation in both themes. Three Playwright cases in `apps/client/e2e/shared-calendar.spec.ts` covered shared sign-in, the editor command and the existing local flow.
- **Landing** shows the anonymous page at widths of 345 and 960 in both themes. It contains a drawing and the desktop link. Only the signed-in desktop can resolve a Grid and its Huddle.
- **Two clients** ran `apps/chatserver/tests/grid-huddle-browser.mjs` with `HUDDLE_SAME_ACCOUNT=1`. The test compared the copied address with the desktop destination, intercepted Google draft and downloaded calendar file. It rejected invalid guests and combined duplicates. Both clients then joined, exchanged audio and video, renewed a missed seat, advanced browser clocks past five minutes, reconnected, exchanged notes, moved a portal and left.
- **Access checks** covered malformed paths, generic responses, origin restrictions, membership and account changes in the Rust server, standalone native parser tests and client unit tests. No testing browser opened a real device.
