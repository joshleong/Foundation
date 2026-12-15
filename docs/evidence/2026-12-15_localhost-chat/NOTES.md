# From localhost to the team room

The browser saves one ChatForm server choice. A pending sign-in belongs to one attempt. Once signed in, the local window uses the ChatForm account for the shared room. Opening Meetings leaves the microphone and camera off.

## Try it

1. Open [localhost ChatForm](http://localhost:1430/#/chat). Select **Team chat and video** and **Connect with Google**. If you already use local chat, choose **Form Industries** in Settings → General → ChatForm’s server.
2. If ChatForm asks you to sign in, use your Form Industries Google account. Approve only when the codes in the two tabs match.
3. Open **Meetings**. The camera button previews locally. Join when ready to share. The [team link](https://foundation-chatserver.vercel.app/grid/company/meetings) opens the same room as a separate website.

## What changed

- [Foundation sign-in](foundation.jpg) keeps the existing title and one primary action. The optional server choice sits just above it. Compare [before](before-phone.jpg) and [after](phone.jpg) at 360 pixels. The design specimen includes the developer email option. The running Google-only page omits it.
- [ChatForm on localhost](chat-localhost.jpg) keeps the server in sight. Search waits until the person signs in. Compare [before](before-chat.jpg) and [after](chat-night.jpg) in night mode.
- [Code in day mode](code-day.jpg), [narrow night mode](code-narrow.jpg), [declined](denied.jpg) and [offline](retry.jpg) use fixtures. The same instructions appear once alongside the code. A blocked popup has a link to reopen Google. Cancel stops waiting.
- Checked `#/design/sign-in` and `#/design/chat` with reduced motion and keyboard focus. The sign-in page keeps its day palette. Four chat states fit at 260, 400 and 560 pixels in day and night with no horizontal overflow.

## What ran

- The local Google button returned a Flowform redirect with localhost on port 1430 as the callback. Flowform redirected to Google. A meeting link retained its destination. An explicit local choice overrode the team default.
- Chromium reached the deployed ChatForm configuration, began a real Google handoff and received a pending poll. Cancelling left no ChatForm session. The live service reported a connected database and listener. The room required authentication. One later health check found the database connected and the event listener offline. Five consecutive checks from the localhost origin then reported both connected.
- The Playwright test in `apps/client/e2e/localhost-chat.spec.ts` used a disposable local Foundation server and a stand-in for the hosted service. It held a poll during cancellation, retried with a new code and verified that the meeting saw the approved account.
- The [camera preview](preview.jpg) used the deployed meeting HTML, styles and scripts inside localhost. A synthetic account and empty roster stood in for authenticated requests. Chromium supplied a 960 × 540 test camera. Closing the preview sent no presence update.
- A real Google confirmation, message delivery and audio and video between different networks still need team members. These checks did not join the shared room or use physical devices.

## Project checks

TypeScript, plan validation, security checks, the design checks and the localhost Playwright test passed. The client rerun passed 721 tests with two skips. The full suite did not pass in one run. Some baseline server tests timed out on Windows, including replay and Vision. The isolated Linux run passed those tests. Its extension tests passed with zip installed locally, and the viewer and script tests passed separately. The Linux terminal prompt timed out. All five Windows terminal tests passed. The browser password test timed out closing installed Chrome and passed with Playwright Chromium.
