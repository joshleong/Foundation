# Invite people to a grid meeting

Open **… → Schedule** on the meeting pill. Set an optional agenda of up to 500 characters. Before sending, check the preview for the recipient, time, agenda and destination. The section link opens the shared Grid at the video collection. A guest link opens just the call, with admission by the host. Only share details intended for the selected person or everyone in the selected channel.

**Private meeting** is off by default. Set it before the first session to invite specific Grid accounts. Only the organizer can review that invitation. Private rooms use shared Grid links and calendar invites to the listed email addresses. Neither Slack nor ChatForm offers a broadcast for a private meeting.

For a local desktop grid, sign in to the team's ChatForm server and use **Copy link** before sending. A ChatForm guest link asks the host to admit the caller. It contains no grid ID or credential. A shared Foundation HTTPS address instead takes a grid member to the meeting. The Google Calendar draft opens in your browser for review when you use **Open in Google Calendar**. Saving and sending happen in Calendar.

Choose **Schedule** on a grid huddle and save the name, start time, duration and optional calendar guests. Choose **ChatForm** or **Slack**, select one person or conversation and read the exact message. **Send via ChatForm** or **Send via Slack** posts it. Return to the schedule to invite another destination. The calendar button is separate. With no guests it adds an event to your own calendar.

The invitation includes the meeting name, the time in the sender’s zone, duration and a link to the call. Names are stripped of mentions and message formatting. Guest addresses stay out of the message. A grid link requires grid access. A ChatForm link requires the host to admit the guest. Changes to the draft do not edit messages already posted.

- **ChatForm** offers people, groups and open or private channels available to the sender. Choose a person to open a direct conversation. On Foundation’s server the message includes a **Join meeting** action without a copy of the card or its files. Agent conversations and channels with an external origin are excluded. A separate ChatForm server uses its own sign-in and receives the reviewed message as plain text.
- **Slack** lists active people and channels that the Foundation app has joined. Choose a person to invite them through the Slack app. See [Slack's message destinations](https://docs.slack.dev/reference/methods/chat.postMessage/) and [people directory](https://docs.slack.dev/reference/methods/users.list/). Invitations use the app identity and need `chat:write`. Listing people needs `users:read`. Channel discovery uses `channels:read` and `groups:read`. Invite the app to the intended channel first. Configure the app with [the Slack manifest](slack-app-manifest.yml) and use **Connect Slack** or set `SLACK_BOT_TOKEN` on the server. If a send cannot be confirmed, check Slack before starting another invitation.
- Use a shared HTTPS `FOUNDATION_CLIENT_URL`. With development sign-in enabled, a loopback client can send local ChatForm previews. Slack previews on loopback require the test service on `SLACK_API_BASE=http://127.0.0.1:<port>`. The browser identifies that stand-in.

## Server

On a local grid, an editor creates a reusable link by posting their signed-in ChatForm ID, the team origin and a unique `request_id` to `/api/boards/:id/meetings/:portal/link`. A repeat for that editor and meeting returns the same room. The host listens only during a joined call. The channel and people lists are separate. GET `/api/boards/:id/meetings/:portal/invite/slack-people` returns active Slack teammates to a signed-in editor. The `slack-person` destination rechecks the recipient before using the app identity to send.

A signed-in person with editing rights opens `GET /api/boards/:id/meetings/:portal/invite?zone=Pacific%2FHonolulu`. The response contains the formatted `text`, draft `revision`, `shareable` and `slackDemo`. The zone defaults to UTC.

POST to the same path and zone with `kind` (`person`, `channel` or `slack`), destination `id`, exact `text`, `revision`, `confirm: true` and a fresh `request_id`. Retry the same delivery with the same ID. A changed message or revision requires another review. Slack requests with no confirmed outcome remain reserved across server restarts. A separate ChatForm server receives messages through its ordinary chat routes after the app rechecks the preview.
