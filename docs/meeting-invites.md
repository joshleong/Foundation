# Invite people to a grid meeting

Choose **Schedule** on a grid huddle and save the name, start time, duration and optional calendar guests. Choose **ChatForm** or **Slack**, select one person or conversation and read the exact message. **Send via ChatForm** or **Send via Slack** posts it. Return to the schedule to invite another destination. The calendar button is separate. With no guests it adds an event to your own calendar.

The invitation includes the meeting name, the time in the sender’s zone, duration and a link that focuses the portal. Names are stripped of mentions and message formatting. Guest addresses stay out of the message. Guests still need grid access. Changes to the draft do not edit messages already posted.

- **ChatForm** offers people, groups and open or private channels available to the sender. Choose a person to open a direct conversation. On Foundation’s server the message includes a **Join meeting** action without a copy of the card or its files. Agent conversations and channels with an external origin are excluded. A separate ChatForm server uses its own sign-in and receives the reviewed message as plain text.
- **Slack** lists channels that the Foundation app has joined. Configure the app with [the Slack manifest](slack-app-manifest.yml) and connect it in ChatForm or set `SLACK_BOT_TOKEN` on the server. If a send cannot be confirmed, check the channel before starting another invitation.
- Use a shared HTTPS `FOUNDATION_CLIENT_URL`. With development sign-in enabled, a loopback client can send local ChatForm previews. Slack previews on loopback require the test service on `SLACK_API_BASE=http://127.0.0.1:<port>`. The browser identifies that stand-in.

## Server

A signed-in person with editing rights opens `GET /api/boards/:id/meetings/:portal/invite?zone=Pacific%2FHonolulu`. The response contains the formatted `text`, draft `revision`, `shareable` and `slackDemo`. The zone defaults to UTC.

POST to the same path and zone with `kind` (`person`, `channel` or `slack`), destination `id`, exact `text`, `revision`, `confirm: true` and a fresh `request_id`. Retry the same delivery with the same ID. A changed message or revision requires another review. Slack requests with no confirmed outcome remain reserved across server restarts. A separate ChatForm server receives messages through its ordinary chat routes after the app rechecks the preview.
