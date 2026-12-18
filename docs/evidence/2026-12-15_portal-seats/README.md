# One camera on the Grid

The [before view](before.jpg) shows Ada’s test camera in the Huddle, the tray and the pinned portal.
The [joined peer](peer-night.jpg) and [camera owner](local-day.jpg) now see a named silhouette in the Huddle. The video plays in the portal.

Run `npm run e2e -w @foundation/client -- section-meeting.spec.ts`. Set `MEETING_SHOTS` to a scratch folder for the [narrow](design-narrow.jpg) and [night](design-night.jpg) specimens. The test visits `#/design/chat` at 260, 400 and 560 pixels, at full and half scale in both themes.

The two-person test uses Chromium test devices and the local Foundation server. It counts video elements attached to the moved stream, checks the peer’s audio, follows the cursor and verifies the original stream plays in the seat again on return. Camera memory in bytes, GPU load and large meetings were not measured.
