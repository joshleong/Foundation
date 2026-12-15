# Meeting stacks and team access

All images use test users and simulated cameras. No team conversations or real footage are included.

- The design gallery covers the meeting pill, invitation destination, agenda, device controls and recording in day and night. The narrow layout scrolls the editor.
- The production client browser tests cover optional calendar consent and a return to the original section, local speech, moving video, live animated roster seats, a timeline replay and an invitation-only meeting. The last test uses three browser profiles. The uninvited member cannot read the transcript or stream either clip.
- In the ChatForm test environment, three separate browsers connect through the Rust server and local Postgres. A participant joins with devices off and then publishes both live tracks. A note persists across leaving and refreshing. A floating video is visible to a second browser. The access test also checks the seat cap and expired presence.
- The team section is open to Form Industries accounts allowed on this ChatForm. Section links do not grant access to any other Grid. Keep the distinction between a shared section link, a scoped guest link, and a desktop preview visible before sending.
- The Calendar and Slack delivery tests use test providers. A local pass cannot establish physical device quality, access from another network, or delivery to a real account.

## Release checks

- The published section opened with the expected topic at desktop and phone widths. The section API required sign-in. No tracks or transcript lines appeared in a fresh session. The sign-in link reached Google with the expected ChatForm callback. A local OAuth stand-in exercised the return to the same section.
- Four and then six Chromium profiles joined the same section across two local Rust server processes connected to one Postgres database. Each profile decoded video from every other profile and received a live audio track from each. The test also turned on devices after joining, reconnected a signaling socket, left and rejoined, moved a portal, followed the cursor, muted, and reloaded a saved note after leaving.
- This verifies browser behavior with synthetic devices on one computer. A call across different team networks remains to be checked. The shared section saves text and optional captions. Recordings, agent avatars and timeline playback were tested separately in the desktop Grid.
