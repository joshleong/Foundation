# Grid meetings

## Two desktops on the shared server

1. On both desktops, select **foundation-chatserver.vercel.app**. Sign in, open **Form Industries** and go to the same section. Both people need edit access to join. Two devices can use the same account.
2. On the first desktop, add **Huddle** or open an existing Huddle. Choose devices and **Start the huddle**. People who can view this Grid can see the live video. Use headphones, or keep the second mic muted if both devices are together.
3. On the second desktop, open that same card and choose **Join**. A second card creates a different room. Drag a video onto the Grid, share a screen, or type a note to check both directions.
4. Leave on each device. Live notes and supported browser captions are available during the call. The server clears unsaved lines when the last participant leaves. Use **Meeting actions → Save to timeline** before leaving to keep your notes and agent replies. The shared server does not record camera or microphone media.

For two devices signed into one account, the tile labeled **other device** gets its own video and counts as a second seat. Its audio starts muted here to avoid echo. Use headphones and open **Invite** in the toolbar, then choose **Listen** to hear it. Updates to the signaling connection keep both videos playing.

A shared server confirms each renewable seat every 25 seconds after checking access. If those confirmations stop for 45 seconds, Foundation opens a replacement connection while keeping the call and video in place. After 65 seconds without confirmation the desktop releases the camera and microphone. Open the same card and choose **Join** to try again. Loss of access ends the call immediately. Older servers continue using scheduled connection renewal.

### Start from a Huddle card

People and agents stand together above the meeting bar. Type in **Find by name** to search all suggestions, including those outside the preview. Press a person’s name or the attached plus to send a ChatForm invitation. A check mark means the invitation was sent. Choose **Show all** to browse the full list. On a narrow card, use the arrows, swipe sideways or press Tab. The upper right holds **Start with agents**, **Previous huddles** and the local recording option when available.

Since 2026-12-20 the lobby has no coast picture: it takes the card's paper colour only, and the rest of this paragraph applies to that colour. Under **Settings → General → Cards**, choose **Grey** to see the coast in daylight on white paper and in moonlight on graphite. **Deep blue** keeps the moonlit scene and **Yellow** keeps the sunlit one in either mode. This choice applies to supported cards on your device. Other participants keep their own colors.

**Grid access** shows who can join. On the shared server, viewers can watch and editors can join. An invitation alone does not grant Grid access. Mic and camera show the browser’s permission state when available. Neither opens in setup.

**Start with agents** joins quietly with the camera, mic and transcription off. Pick a posted Council member and address them by name in Notes. Try “Rowan, what CAD files are in this section?” or “Rowan, list the table names” with the seat’s actual name. The list uses up to eight safe titles from that section. It does not inspect models. For a spoken question, choose transcription before a regular join.

Select the overlapping portraits to return to the call. **Invite** opens suggestions. Sound mutes incoming participants and agent speech together. The phone icon leaves. Drag your video by its grip and resize a pinned video from a corner or with + and −. The return preview appears over the original Huddle before release. Escape cancels.

**Previous huddles** lists this card’s saves. Open one on the timeline to read it paused. During a call, open **Meeting actions → Archive** to check earlier notes. Leave before playing an earlier save.

### Catch up from Today

**Active Grids** shows the live agent, device and Huddle counts in each Grid you can read. Choose the Grid name to visit its busiest Huddle. The row below it shows the latest save from that call, with the local save time, agent replies and distinct cards linked in those replies. Replies include agent greetings. The server leaves private text and participant names out of this list.

Choose **Replay** to start at the last saved exchange on the Grid timeline. The Grid stays live and your camera and mic stay off. If you are already in a call, finish it before replaying. A natural local voice can read agent lines when available. Use **Show note on Grid** or **Show table on Grid** under a reply to see the current card without closing playback. A removed card can still be mentioned in the transcript.

If the same Huddle starts a new call, **Replay earlier call** opens the last saved exchange from an earlier call on that card. The first save in the new call takes its place. The two calls stay separate on the Grid timeline. Both views draw from the 30 most recent saves on that Grid.

### Find a Huddle after everyone leaves

1. In **Today**, open **Saved Huddles** and choose a Grid. If you have more than six Grids, type part of its name to narrow the list. You can choose any Grid you can read, including one with no saves.
2. The Grid opens with its timeline paused. Choose **All** for the widest range. Look for the day, line count, linked cards and agent names to find a conversation. Select the call to read it, then press **Play**. You can also press **Space** with the timeline track focused.
3. **Replay from the start** plays the earliest saved call in the visible range. **Skip pauses** shortens long gaps. Local voices can read the saved agent lines aloud. These voices are generated from text. Shared saves contain notes and links to the current cards, without camera footage or original audio.

### Send someone to the same card

1. In a section, use an existing Huddle or open the command menu and choose **Add a Huddle**. On the shared Foundation service, editors can choose **Meeting actions → Share and schedule**. Check the Grid and section, then copy the link. The address stays with the card between calls.
2. The person opening the page chooses **Open in Foundation**. Use an updated desktop signed in to the shared server. Foundation checks the selected account and opens that Huddle on its Grid. Grid members can watch. Editors can choose devices and join. Opening a link grants no new access and leaves the camera and microphone off. If you are already in a different call, finish it and open the link again.
3. For later, choose **Add to calendar**. Enter the agenda, local time and guest addresses. **Review event** shows the same destination and a preview. Use **Open in Google Calendar** to review and save there or **Download .ics** to import the event elsewhere. Check that guests have Grid access before sending. Closing the panel discards its local draft. The shared service stores no Calendar connection for this action.

### Invite a helper

Before you join, select **Local Whisper · English** in **Transcription** if you want this computer to turn your speech into live notes. The shared lobby starts with transcription off. A browser transcription service may send speech off-device. You can leave transcription off and type instead.

In the call, choose **Invite an agent** and invite **Sage** for decisions or **Piper** for follow-ups. Each gets a tile. They work from spoken captions and typed notes. Try “We decided to test Torotron today” followed by “Sage, what did we decide?” or “I will check the microphone” followed by “Piper, what are the next steps?” A helper can also flag a commitment or decision as you speak. These two helpers use phrase matching. They have no Grid tools or general question-answering model on this server.

The voice selector applies to your device. A desktop with the Foundation voice models installed can run `node scripts/meeting-voice/companion.mjs` from its checkout to use local Kokoro and Whisper. Keep it running during the meeting. After a restart, launch it again. Local Kokoro is the default for new speech, including older ChatForm replies without audio. If unavailable the text stays visible. Choose **Natural device voice** explicitly to use a qualifying installed voice. A failed synthesis request never switches voices automatically. Read replies in Notes. **Stop** silences a spoken response for the room. **Let go** removes the helper.

If an older window still says **Couldn't reach the server**, leave the failed call, update Foundation on both devices, then reopen the card. If people appear but the video stays blank, check device settings and network access for peer-to-peer media. The separate web team room below has its own participants.

## Shared Council and review history

1. On the desktop that will host the Council, run `npm run voice:install` if the meeting dependencies are missing. Run `node scripts/meeting-voice/install-council.mjs` once. This downloads a pinned, checksum-verified Qwen 2.5 1.5B model. On a trusted checkout with these models installed, run `npm run voice:register` once to let Foundation desktop start the Council and installed speech companion when you invite a Council member or press Retry. The checkout and Node path are stored in `~/.foundation/meeting-models.json`. Keep the checkout available. Remove that file to opt out. Nothing starts at login. The desktop stops its own models when it quits. You can also run `node scripts/meeting-voice/council.mjs` and the optional voice companion manually. Both listen only on loopback.
2. Select the plus on a member’s silhouette to start muted with the camera off, or use **Invite an agent → Council** in a live Huddle. Up to three named members can join. The bottom-right Council lists members across this shared Grid, including those in other sections. If you enter a name already taken, choose **View** to open that member’s profile. A visiting member keeps its home and role. The inviting computer uses its own local model and only the current meeting’s section for Grid context and edits. No provider account is connected by choosing its icon. For speech, select local Whisper and unmute. Foundation retries while the local speech service starts. It keeps an explicit Off choice. Use Notes for typed questions or choose **Use local Whisper** in the agent menu when ready.
3. Keep the Grid open and say “Rowan, what should we check first?” or type the question into Notes. Say the name first or last (“What should we check first, Rowan?”). With just you and one member in the call, you can leave the name out, except to put something on the Grid. “Rowan, what notes are in this section?” lists local note card titles directly from the Grid and counts repeated names. The short list skips page references, margin comments, Text and unsupported imports. It flags omitted or unreadable titles. The local model can use the recent discussion and excerpts from the live section, including note text, checklist ticks, table rows and rule titles. Treat generated words as drafts. Say “Rowan, write a checklist for testing both cameras” for editable checkboxes or “Rowan, make a table of checks and owners” for cells. “Rowan, create a note with a checklist” keeps the list in a note. Choose **Show table on Grid** or **Show note on Grid** below the answer. A participant can request an answer. Only the inviting device can ask that seat to add a card. Stop cancels a local turn. Let go dismisses the seat.
4. **Save to timeline** keeps your own live lines and agent replies for Grid readers. Save again to include later lines. The live buffer has 120 lines and a saved review holds up to 600. **H** opens the Grid timeline. The section clock narrows it. Replay uses local voices for the agents and leaves the Grid live. For saved notes, **Skip pauses** shortens gaps longer than 15 seconds to four seconds. Clear it to play in real time. Today lists active Huddles. Click a row to enter its Grid.

### Ask about an edit during the call

After someone edits a checklist, try “Rowan, what is the first task on the current checklist?” For a particular table, say “Rowan, read row 3 in Bays.” With **Local Whisper** selected before joining, say the name first or last. You can also type in Notes. The inviting desktop quotes the synced row, names the card and reads any checkbox state. Row numbers follow the sheet. Task and item numbers skip the header.

Use a unique table name if several match. A direct reading needs the full entry to fit in 500 characters with its labels. It covers tables up to eight columns wide and the first 40 rows. If a value is hidden or unavailable, check the sheet. The quote describes the recorded value. It cannot confirm a test result.

For advice, ask “Rowan, what should we check about the first task?” This sends a short excerpt to the local model. To ask about the conversation instead, mention what was said earlier.

This is a short reference, up to 1,100 characters from at most 12 cards in this section. A sheet contributes up to six rows from its first 40 rows and eight columns. The reader uses ordinary cells and checkbox states. It skips long cells, formulas, link and image fields, merged or filtered sheets and incoming data feeds. A rule card supplies its clauses and titles. Verify results on the original card. An agent cannot inspect a CAD file from its name or certify a design. Answers are shared in the call and can be saved to the timeline.

### Hosting a bounded engineering review

Run `node scripts/review-host.mjs <private-manifest.json> --run` on the host. Only an administrator can prepare restricted Grids. A local sign-in uses a disposable server, and the company server uses Foundation's normal Google flow. The manifest includes `base`, the expected `email`, an ISO `until` within 14 hours and `reviews`. Each review has a new Grid `id`, `name`, `brief`, a rectangular `rows` table including headers, absolute `files` paths, a new private `channel` slug, one to three `agents` with name, role and roster key (`agent`), and up to twenty `rounds` with `afterMinutes` and an `ask` starting with the agent’s name and a comma. The first image and optional off-call critique go to the requester’s private ChatForm conversation. Keep manifests outside source control.

The standalone review host uses the prepared brief and selected rows from the manifest. Live section excerpts apply to seats invited from the desktop. The review publishes labelled model drafts in that conversation and saves the generated discussion to the Grid. The requesting account and server administrators can access the restricted Grid. The host never acquires a camera or microphone. Someone joining under that account may request a note, checklist or table. After an interruption, keep the private manifest and its adjacent `.round-*` files together. These files contain opaque line IDs. The host checks the live room and saved history before retrying delivery. An ambiguous write stops that round. Give the manifest an ISO `startedAt` to keep the original schedule across restarts. To end early create a file with `.stop` appended to the manifest path. The host leaves and signs out its session at the deadline. The host computer must stay awake. The host watches for the same seat confirmations as a desktop. Scheduled prompts wait for the handoff and a confirmed Council roster. A timed-out prompt with uncertain delivery is never resubmitted automatically.

#### Recover missing Council members

If the host reconnects after an outage and some members are missing, open **Today** with the same account. In **Active Grids**, check the Grid name and agent count. Choose **Restore Council** then **Invite again**. Leave the original host running. **Waiting for host** lasts until its next connection, normally within four minutes. Check the count again. An existing member keeps their seat and opening greeting. The retry leaves the timeline intact and sends no messages to people.

The control only appears for an editor who owns the running review, with a single sending device, fewer than three agents and no discussion beyond their opening greetings. It can also appear when the original roster has only one or two members. The host can only retry the invitations it already had. If someone joins, starts a discussion or stops the agents first, the request lapses. A stopped host cannot be restored from Today.

## Form Industries team section

Choose **Meetings** in Form Industries ChatForm or open [Form Industries / Meetings](https://foundation-chatserver.vercel.app/grid/company/meetings). Sign in with your company Google account. The web page shows the shared section, including its discussion and team transcript. The rest of your Grid stays in Foundation.

Turn on **Camera** to preview your video. This does not join the room. Choose the **Device settings** gear to pick a camera and microphone before joining or during a call. Camera and microphone start off. **Join** publishes the devices you selected. Drag your portal by its grip or choose cursor follow in **…**. Use **CC** to share captions with consent when the browser supports speech recognition.

**Open in Foundation** opens the same room in the updated desktop app. Use the same Form Industries account for ChatForm. On a Grid with a linked invitation, **Open room** opens this conversation and **Show on Grid** keeps the video alongside the transcript as you work. If you already joined on the web, the card shows that connection. Leave in the browser before joining here to avoid a second microphone. Refresh an old tab after updating.

Members of Form Industries ChatForm can read the team notes and completed captions. The view shows the latest 200 entries. Up to six people can connect directly using WebRTC. Some networks block these connections. Video and audio in this shared room have no archive. To record a call, invite agents, play their voices back or limit access to specific people, use the Grid meeting below.

## Meet in a section on the full Foundation server

In a Windows or Mac browser, **Get the desktop app** opens the [latest release](https://github.com/joshleong/Foundation/releases/latest) in a new tab. Look beside the access note before joining, or beside **Open room** on a linked team card. The installers are for Windows x64 and Apple silicon Macs. You can keep using the browser. Opening the download page leaves your meeting where it is.

Add **Huddle** to a section. A meeting starts open to this Grid. Anyone who can open the Grid can see a live room, listen, join and drag their own video onto the Grid. The compact pill stays beside the videos. Click **…** for **Schedule**, **Copy link**, **Notes** and **Archive**. **Transcript** moves the view to the linked transcript card. Escape folds the menu. A scheduled meeting has a transcript card even when no one is there yet.

**Schedule** lets an editor set the time, agenda and email addresses. The invitation preview shows the selected destination, what will be discussed and what the link will open. A shared Foundation HTTPS link opens the Grid and frames the meeting inside its section, including after browser sign-in. A recipient still needs Grid access. A local desktop with a separate ChatForm server can instead share a guest link that opens only the call. To hold a review where everyone works on the Grid, use the same shared Foundation server.

**Private meeting** restricts entry to the organizer and invited accounts that also have Grid access. Set it before anyone joins. Only the organizer can change the private invitation. The Grid retains a locked card and time. The invitation details, transcript, camera recordings and replay require their own access check. Private calls use email invitations on a shared Grid. They do not offer channel broadcasts or guest links. Once the meeting has run, use a new meeting to change who can see its history.

Add a Huddle in a section and choose **Schedule**, or ask a grid agent to set up a meeting. Give it the section, title, date, local time with timezone, duration and confirmed guest emails. For example, “Set up a 45-minute Airform review in Design on January 15, 2027 at 9 am Hawaii time. Invite kai@example.test.” Choose **Schedule** on the portal to review the draft. The link opens the grid and frames the portal. It contains no credentials and grants no access.

Use the **Device settings** gear to choose a camera, microphone and, when supported, speaker. You can switch during the call. If a switch fails, the current device stays connected. A person presses Start or Join. Everyone with grid access can watch or listen to a grid huddle. The browser's speech service may send audio off-device when the mic is on. Speech support varies. Type in Notes or on the transcript card when recognition is unavailable. The card follows the latest session. The portal's Archive holds previous sessions. Audio/video recording is a separate action. Move the portal using its card bar. The transcript stays in its section and can be moved independently.

## Live portals and playback

As you pan, nearby live previews start one at a time after the Grid settles. Once you join, you can move away without leaving the call. The Grid stops drawing the offscreen stage while the call pill keeps playing audio. Choose **Back to the huddle** to see the current cameras and shared screen again.

Drag directly from your own camera onto the grid. The **Drag to grid** handle also opens the placement menu. Escape cancels a drag. The in-call and replay views use the same character roster as the grid. A fallback appears while an avatar loads or when the host has no character for that seat.

After joining, select a teammate’s silhouette to find their camera on the Grid. For your own video, use **Find on grid** in the corner of your seat. The portal gets a brief outline. If it is out of view or behind the side menu, your Grid pans to show it at your current zoom. A teammate’s cursor can keep moving independently. Choose **Back to the huddle** in the call tray to return.

In meetings that support moving agents, drag an agent from its seat onto the Grid. The target beside its name finds the avatar. To bring it back, open the avatar’s menu and choose **Return to room**. In a call, a joined editor can move agents. In a recorded agent review the organizer moves them. The starter roster uses the animated version of Ember for Sage. Its mouth moves during speech. An avatar chosen explicitly keeps its own animation.

Put a supported CAD file in the meeting section before the review starts. Choose **Show CAD**, then choose a model if the section has several. People watching on the Grid see the same model. Each person can rotate and zoom their view. **Hide CAD** clears the presentation.

**Move my portal** is beside the in-call controls. **Place on grid** puts your video beside the call. Drag it or use the arrow keys. Shift moves it farther. **Follow my cursor** tracks your pointer on the grid. **Return to room** removes the floating face. Each participant controls their own placement. Other joined people in the same room see its position. The floating video is muted because the call already carries the audio.

Choose **Record → Record everyone** to start a recording. Everyone sees REC and can opt out with **Don't record me**. Opting out stops future media and portal samples for that person. It does not erase earlier clips, turn off transcription or hide your contributions to the grid. Choose **Off** for mic transcription before joining if you want to speak without transcribing your mic.

Stop recording and let each browser finish uploading before closing it. When everyone leaves, the meeting becomes a single card in **Around this moment** on the Grid timeline. Choose **Play on timeline** in the meeting pill or its **Archive**. **Play review** uses the same timeline for an agent-only review. These buttons start playback at the first recording or stored voice. You can still scrub back to the beginning. Selecting the meeting on the timeline brings its location into view and waits for Play. To leave a shared clock in the section, editors can choose **Archive → Add clock to section**. The timeline stays beside the Grid and plays at the pace of the recording. Press **Play**, drag the time marker or choose a transcript line. **Recorded Grid** shows the section as it was then. A camera keeps playing as its tile moves and returns. A presented CAD model stays visible until the presenter hides it. The recorder samples positions and model visibility five times per second. Rotation and zoom stay local. Switch back to **Transcript** to follow the words. **Sound** controls recorded microphones, screen shares and stored agent voices. Unrecorded stretches can still have notes. Seek outside the meeting or return to now to leave the recording. Private sessions stay in their access-controlled archive.

In the section header, open the clock and drag the playhead into the conversation. **Replay meeting** opens at that point. At the live edge it offers the latest finished meeting in the range. The section snapshot shows only the lines reached by the replay clock.

## Agents

- In an open Grid meeting, choose **Invite an agent → Sage · Grid** to work in the section. Try “Sage, add a note called Test plan: Verify the prototype before Friday.” Ask “Sage, bring up the latest CADs for Airform One” to look among this Grid’s uploads. A unique matching model can be placed as a linked card. Notes, checklists and these file lookups run locally. More general tasks use your configured agent and can consume credits.
- Choose **Council** in the picker to see agents posted to this section and the whole Grid. Their names, models and availability come from the Council. T3 agents use their own Council threads. The Council stays closed until opened. Use its message icon to address all members. Escape folds the composer and keeps a draft.
- For Grid work the inviting editor must be present and start a spoken or typed line with the agent’s name. Other participants, ambient remarks and interim captions cannot start Grid tasks. Only the request is passed to a new agent run. The agent has normal Grid tools and receives Grid context. Stop interrupts the run. Leaving releases these seats. Guest, private and shared ChatForm rooms do not offer Grid work.
- **Piper · Actions** and **Sage · Decisions** use the last 40 lines locally. Piper listens for commitments such as “I will send that tomorrow.” Sage picks up decisions such as “We decided on the blue finish.” Ask “Sage, what did we decide?” for a recap.
- For a **Transcript** agent, optionally give up to five short comma-separated topics. A name or matching phrase in a person's finished line can prompt one answer. An explicit name takes priority. Interim captions, system messages and other agent replies cannot trigger turns. Busy rooms rate-limit replies. A model can receive recent transcript lines and use paid credits.
- Choose **AI voice** before inviting each agent. **Kokoro · local** is the default when installed. **ElevenLabs · API** requires confirmation for that seat and uses paid credits on each generated reply. **Text only** keeps answers silent. Muting a speaker on your own device does not stop generation for others. **Stop** interrupts a turn for the room. Remove a seat with **Let go**. The next session starts without those seats.

- With an OpenAI key and model configured in Settings → Agents, choose Council → Add agent → ChatGPT → Name → Use Codex for meetings. That sets the alias Codex and selects Builder. The seat uses the team's configured OpenAI model. It has no connection to a particular Codex desktop session.
- In the portal choose Invite an agent → Transcript → Codex. Recent transcript lines go to OpenAI for spoken answers. Address the agent by name. With one participant and one agent, the agent can respond without a mention. The spoken path has no tools. Use the grid builder to change the grid.
- Transcript agents use API models with only the current transcript. T3 and Claude Code cannot serve as transcript-only agents.
- The board tool `schedule_meeting` requires `name`, `starts_at` (ISO with offset) and `request_id`. Optional fields are `section`, `duration_minutes` (5–720, default 30), `attendees` (up to 40 emails) and `huddle` for an existing grid portal. Reuse the request ID for a retry. The result includes `id`, `transcript`, `section`, `link` and draft status. The tool never sends. Use `huddle_transcript` with the portal id to read the archive. Use `open_huddle` for an unscheduled call.

## Speech on the Foundation host

When the host has both models installed, English-language browsers default to Whisper in the lobby. Kokoro is the default for new agent invitations. Each person can change their transcription choice before joining.

Run `npm run voice:install` in the source checkout on the host. This installs optional dependencies in `scripts/meeting-voice` and downloads pinned models to `.tools`. The full-precision [Kokoro model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) and quantized [Whisper base English model](https://huggingface.co/Xenova/whisper-base.en) use about 403 MB of weights. They run on the host CPU with remote model loading disabled. No model runs during installation. Set `FOUNDATION_KOKORO=0` or `FOUNDATION_WHISPER=0` to disable either. The optional models are separate from the desktop download.

In the lobby, choose **Whisper · English** for local recognition. Inspired by [Hex](https://github.com/anomalyco/hex), this uses a local model directly. On a shared deployment, “local” means the Foundation server. The browser sends short 16 kHz mono phrases there when you speak. It discards silence and ends each phrase after a pause or 12 seconds. Whisper returns final text only. Mic chunks are not archived by the recognizer. **Browser** uses your browser's recognition service, which may send audio to its provider. **Off** leaves typed notes available. Switching off transcription does not turn off call audio or recording.

For API speech set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` in the server environment and restart the host. The [ElevenLabs speech endpoint](https://elevenlabs.io/docs/api-reference/text-to-speech/convert) receives the reply text with the multilingual v2 model. The host generates a single clip per answer and shares it across listeners. Recorded clips stay with their line. Otherwise a small memory cache releases them within a minute. The replay never calls a voice provider. Unavailable speech falls back to text.

## Calendar and connectivity

On a desktop with its own local grid, sign in to the team's ChatForm, then choose **Copy link** on the meeting. This works before scheduling or starting. The link identifies a host account and a room. Only that host, signed in to the same account with the meeting open and joined, can answer. On hosted HTTPS grids the ordinary link still focuses the card and requires grid access. A loopback preview without a separate ChatForm is local to the device.

The guest opens the link in a browser, signs in with their ChatForm Google account, chooses devices and presses **Ask to join**. The host can admit, decline or disconnect a caller. Up to five guests can connect. They see live call media and new transcript lines. Their typed notes are saved. Their media is not recorded. A guest cannot start a recording, trigger an agent turn or see the rest of the grid. The host must remain in the meeting. Guests need direct WebRTC connectivity for media. An unsuccessful connection can require a different network.

See [Google Calendar setup and sign-in](calendar-connection.md) for per-person authorization and [Slack and ChatForm invitations](meeting-invites.md) for the preview and send steps. Each destination requires a deliberate send. Google invitations do not guarantee acceptance.

Use a shared HTTPS client address in `FOUNDATION_CLIENT_URL` with a reachable Foundation server. Localhost links are local previews. Set `FOUNDATION_ICE_SERVERS` to a JSON array of RTCIceServer entries including a TURN relay for networks where direct connections fail. Calls use the existing peer mesh. Test across the actual networks before a review.

On a shared HTTPS deployment an editor can download an .ics draft and invite guests through their calendar. Downloading sends nothing. For an optional managed organizer configure the server with that organizer's Google OAuth credentials. Enable the Calendar API, authorize the calendar.events scope for offline access, and supply these environment variables outside the repository.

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

- GET `/api/meeting-voice` returns available providers. POST `/api/meeting-voice/preview` accepts a local helper name. GET `/api/meeting-voice/:line` checks the session audience and serves that reply's audio.
- POST `/api/meeting-speech/:board/:portal` accepts at most 384,000 bytes of signed 16-bit little-endian PCM from a signed-in, joined, unmuted participant. The client delivers recognized text as an ordinary speech line.
- POST `/api/huddles/:id/agents` accepts `board`, `name`, an optional local `helper` or model `topics`, and `voice` (`kokoro`, `elevenlabs` or `text`). Paid speech requires `confirmVoice: true` and a joined editor.

- GET `/api/boards/:id/meetings/:portal` returns the draft, link and delivery state for a human grid editor. The attendee list lives in the server database and is absent from the shared card. An agent prompt containing addresses follows the usual agent conversation rules.
- POST the same path plus `/send` with the reviewed `revision`, `link`, `confirm: true` and `request_id`. The server checks the current person, board, active section, designated organizer and exact draft. It serializes delivery and uses a stable provider event ID. A retry after success returns the original sent time.
- GET the same path plus `/transcript` returns the latest grid session's start and lines for an authorized grid reader. No ChatForm rooms or recordings. The timeline stores the original section and each move during a call. Older calls lack those records and fall back to the current section.

Google references are [Calendar events.insert](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) and [OAuth for web servers](https://developers.google.com/identity/protocols/oauth2/web-server).

Grid viewers can follow a meeting they have access to and read its transcript. Adding lines or starting a Grid session requires a signed-in writer. An admitted ChatForm guest can speak and type while their host is present. Guest access ends with the host.

Scheduling retries with the same board, person and request ID return the original portal, transcript and draft revision, including after a restart. See the [server regression checks](evidence/2026-12-13_grid-meetings-repairs/NOTES.md).
