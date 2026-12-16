# From a shared Huddle into a note

[An editor invites a posted Council member](invite.png) on a development server. [A named request and response](reply.png) appeared in both Chromium windows. The generated draft is a test output. Its content is not a measured device check.

With local Qwen installed and running, set `HUDDLE_COUNCIL=1` in the [two-instance test](../2026-12-15_shared-huddles/README.md). The browser check runs through the invitation, answer, note link and Save to timeline. The Rust integration test `council_call` inspects the live Y.Text, section, duplicate answer, permission boundary, device-scoped history and membership after departure. A second sign-in test used a synthetic camera and advanced browser clocks through renewal. The moved stream remained on one video element.

A separate review host ran a timed two-seat review on an isolated Rust server and received two private ChatForm message receipts, one created note and one updated timeline entry. Room speech and camera capture were off. See [replay](../2026-12-15_shared-replay/README.md), [Today](../2026-12-15_active-grids/README.md), [portal seats](../2026-12-15_portal-seats/README.md) and [section uploads](../2026-12-15_section-uploads/README.md).
