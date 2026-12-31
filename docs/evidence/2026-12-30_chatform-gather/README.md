# ChatForm and the people in a huddle

December 30, 2026 · Windows · Chromium · local scratch users and a scripted agent

## What to look for

- **Huddle.mp4** shows one cycle of the greeting on the real sign-in page. The browser rendered 168 frames at 30 fps with each CSS animation advanced to the same clock. The hands turn a little after the arms bend.
- **01–02** show the day sign-in and first visit. The avatar saved to the scratch account and reopening the editor restored the glasses.
- **03–05** show a private note preview, the cost warning before asking Shiba and the narrow view after a single thread reply.
- **06–08** show the night sign-in, the chat window and the linked note framed on its grid. The browser kept the conversation open in the original window.
- **09–11** show the greeting, invitation states and camera-off call from the ChatForm design page. The last is a design example with sample captions and recording indicators.
- **12–13** show two sizes of a huddle on a scratch grid. The short row and tall ring were checked in both themes.

## Checks

The production browser build ran with the repository's test hooks. The local runner used separate ports and started the API server, Vite preview and Playwright together. The Chromium installability check returned no errors. The test dispatched installation events to exercise the button. No Windows installation, taskbar pin, external Google sign-in, real invitation or paid model call took place.

The ChatForm tests cover a draft shared between browser windows and restored after reload, one-shot login return addresses, per-person channel preferences, thread replies, permission checks and reopening a grid item. The existing phone, multi-person chat and sharing scenarios also passed. The huddle tests cover both row and ring placement, who can see a person's presence, inviting a scratch user, keyboard focus and reduced motion.

TypeScript passed across the workspaces. The client suite had 1,349 passes and two skips, and all 138 ChatForm server tests passed. The full repository run and its repeat stalled at the same five-minute timeout in the Windows Claude Code child shutdown test. The local dependencies came from a checkout with the identical lockfile because npm could not finish installation in this workspace.
