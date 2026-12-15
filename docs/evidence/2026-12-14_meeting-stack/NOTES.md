# Meeting stacks and team access

All images use test users and simulated cameras. No team conversations or real footage are included.

- The design gallery covers the meeting pill, invitation destination, agenda, device controls and recording in day and night. The narrow layout scrolls the editor.
- The production client browser tests cover optional calendar consent and a return to the original section, local speech, moving video, live animated roster seats, a timeline replay and an invitation-only meeting. The last test uses three browser profiles. The uninvited member cannot read the transcript or stream either clip.
- In the ChatForm test environment, three separate browsers connect through the Rust server and local Postgres. A participant joins with devices off and then publishes both live tracks. A note persists across leaving and refreshing. A floating video is visible to a second browser. The access test also checks the seat cap and expired presence.
- The team section is open to Form Industries accounts allowed on this ChatForm. Section links do not grant access to any other Grid. Keep the distinction between a shared section link, a scoped guest link, and a desktop preview visible before sending.
- The Calendar and Slack delivery tests use test providers. A local pass cannot establish physical device quality, access from another network, or delivery to a real account.
