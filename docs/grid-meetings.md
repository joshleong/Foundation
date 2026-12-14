# Grid meetings

Add a Huddle in a section and choose **Schedule**, or ask a grid agent to set up a meeting. Give it the section, title, date, local time with timezone, duration and confirmed guest emails. For example, “Set up a 45-minute Airform review in Design on January 15, 2027 at 9 am Hawaii time. Invite kai@example.test.” Choose **Schedule** on the portal to review the draft. The link opens the grid and frames the portal. It contains no credentials and grants no access.

A person presses Start or Join. Everyone with grid access can watch or listen to a grid huddle. The browser's speech service may send audio off-device when the mic is on. Speech support varies. Type in Notes or on the transcript card when recognition is unavailable. The card follows the latest session. The portal's Archive holds previous sessions. Audio/video recording is a separate action. Move the portal using its card bar. The transcript stays in its section and can be moved independently.

## Agents

- With an OpenAI key and model configured in Settings → Agents, choose Council → Add agent → ChatGPT → Name → Use Codex for meetings. That sets the alias Codex and selects Builder. The seat uses the team's configured OpenAI model. It has no connection to a particular Codex desktop session.
- In the portal choose Invite an agent → Codex. Recent transcript lines go to OpenAI for spoken answers. Address the agent by name. With one participant and one agent, the agent can respond without a mention. The spoken path has no tools. Use the grid builder to change the grid.
- Meeting voices use API runtimes with only the current transcript: no prior agent history or grid pictures. T3 and Claude Code refuse spoken turns.
- The board tool `schedule_meeting` requires `name`, `starts_at` (ISO with offset) and `request_id`. Optional fields are `section`, `duration_minutes` (5–720, default 30), `attendees` (up to 40 emails) and `huddle` for an existing grid portal. Reuse the request ID for a retry. The result includes `id`, `transcript`, `section`, `link` and draft status. The tool never sends. Use `huddle_transcript` with the portal id to read the archive. Use `open_huddle` for an unscheduled call.

## Calendar and connectivity

Use a shared HTTPS client address in `FOUNDATION_CLIENT_URL` with a reachable Foundation server. Localhost links are local previews. Set `FOUNDATION_ICE_SERVERS` to a JSON array of RTCIceServer entries including a TURN relay for networks where direct connections fail. Calls use the existing peer mesh. Test across the actual networks before a review.

On a shared HTTPS deployment an editor can download an .ics draft and invite guests through their calendar. Downloading sends nothing. For direct delivery configure the server with an organizer's Google OAuth credentials. Enable the Calendar API, authorize the calendar.events scope for offline access, and supply these environment variables outside the repository.

| Variable | Value |
| --- | --- |
| FOUNDATION_CALENDAR_ORGANIZER | Foundation sign-in email authorized to send, matching the Google account |
| GOOGLE_CALENDAR_CLIENT_ID | OAuth application client ID |
| GOOGLE_CALENDAR_CLIENT_SECRET | OAuth application secret |
| GOOGLE_CALENDAR_REFRESH_TOKEN | Organizer's refresh token for that client |

The organizer reviews guests and confirms sending. Google creates one event on the authorized primary calendar with guest notifications enabled. Change a sent event in Google Calendar. Creating a new draft for the same sent portal is blocked. After a lost response, a retry reads the deterministic event and confirms delivery only if its title, times, guests and grid link match the approved draft. A mismatch stays unconfirmed. A calendar invitation does not add someone to a restricted grid.

## Joining and getting connected

Open the meeting link while signed into the grid. Choose **Mic** and **Camera** before starting or joining. With both off, you can listen and type without opening either device. Turn either on in the call. Grid members with access to the portal can watch or listen over a direct connection. A browser speech service may receive voice for transcription. Typed lines work without speech recognition.

Foundation tries a direct call first. If a peer is still connecting after three seconds, select **Use relay** in the portal. Ask the other participant to select it too. Only joined people who opt in exchange camera and microphone packets through the Foundation server. This allows the server to read the packets. Use HTTPS in deployment. **Use direct** stops relay use for your connection. Leaving or losing the socket clears the choice. Screen sharing still requires a direct connection.

The relay needs a secure context with WebCodecs and audio and video track processors and generators. It is intended for small rooms. It uses one VP8 encoder per participating camera, up to 640 × 480 at about 15 fps, and Opus audio. Each sender has a traffic budget and slow consumers drop frames. Relayed packets are transient. The existing, separately controlled recording and transcript features still apply.

## Server

- GET `/api/boards/:id/meetings/:portal` returns the draft, link and delivery state for a human grid editor. The attendee list lives in the server database and is absent from the shared card. An agent prompt containing addresses follows the usual agent conversation rules.
- POST the same path plus `/send` with the reviewed `revision`, `link`, `confirm: true` and `request_id`. The server checks the current person, board, active section, designated organizer and exact draft. It serializes delivery and uses a stable provider event ID. A retry after success returns the original sent time.
- GET the same path plus `/transcript` returns the latest grid session's start and lines for an authorized grid reader. No ChatForm rooms or recordings. The timeline stores the original section and each move during a call. Older calls lack those records and fall back to the current section.

Google references are [Calendar events.insert](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) and [OAuth for web servers](https://developers.google.com/identity/protocols/oauth2/web-server).

Repair checks (2026-12-13): schedule_meeting has a schema-valid viewer refusal sample. The reported T3 listing test passed unchanged in the baseline; source inspection found no causal change, so no speculative T3 fix was made. Windows sandbox checks use a temporary tsx launcher workaround for the blocked account lookup.

Server repair checks: private transcript archives use the real caller and stay member-only, including for admins. Grid huddle sending, state changes and transcript lines require a person who can write. Scheduling retries use a SQLite claim and return the same portal, transcript and draft revision across concurrency and a fresh process. Focused server tests pass for these cases. Commits are blocked by the sandbox denying the worktree Git metadata outside this folder.

Spoken isolation and lost-response calendar reconciliation also pass their server regressions. Typecheck, security and plan validation pass. The full suite reports a crowded-board performance failure and a Windows Claude Code silence failure, then stalls in process cleanup. Browser access is unavailable. See [repair checks](evidence/2026-12-13_grid-meetings-repairs/NOTES.md).
