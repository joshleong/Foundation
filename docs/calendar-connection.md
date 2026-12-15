# Google Calendar in grid meetings

After you sign in, Foundation offers **Connect Google Calendar** if your server supports it. Choose the verified Google account with the same email as your Foundation account. **Not now** takes you directly to the grid. You can connect later or disconnect in **Settings → General**. Disconnecting removes the saved connection from Foundation. Existing events stay on the calendar. You can also remove the app's grant from [Google Account connections](https://myaccount.google.com/connections).

Open a grid huddle, choose **Schedule**, and save a future meeting. Review the title, date, guest list and grid link. Confirm to add it to your primary calendar and have Google notify the listed guests. Leave the guest list empty to create an event for yourself. Guests may need to accept an invitation before it appears on their calendar, and the link grants no grid access. A portal has one calendar event. Change it in Google Calendar once sent. Connecting alone creates no events.

## Server setup

1. Use a shared HTTPS Foundation deployment. Set `FOUNDATION_PUBLIC_URL` to the server origin and `FOUNDATION_CLIENT_URL` to the web client origin. Keep development sign-in off on shared servers.
2. Enable Google Calendar API for a web OAuth client. Register `<FOUNDATION_PUBLIC_URL>/auth/calendar/callback` as an authorized redirect URI. Configure the appropriate Workspace audience or test users. Store `GOOGLE_CALENDAR_CLIENT_ID` and `GOOGLE_CALENDAR_CLIENT_SECRET` outside the repository and restart Foundation.
3. Google asks for verified identity and permission to manage events on calendars the person owns. Foundation uses `openid email` and `https://www.googleapis.com/auth/calendar.events.owned` with offline access. It creates a primary-calendar event only after an editor confirms it. See [Google's web server authorization guide](https://developers.google.com/identity/protocols/oauth2/web-server) and [Calendar event insertion](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert).
4. The existing [designated organizer setup](grid-meetings.md#calendar-and-connectivity) still works. That organizer needs no separate personal connection. The server's organizer credential is never used for a different person.

## Connection lifecycle

### One event through desktop ChatForm

On a local desktop, use **Copy link** with the team's ChatForm signed in. In Schedule choose **Review event**, check the date and guest addresses, then **Continue to Google**. Select the same account as in ChatForm. The existing ChatForm Google client and `/auth/google/callback` handle a separate, one-use approval. Enable the Calendar API and the [owned calendar events scope](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) for this Google project. **Open in Google Calendar** opens a prefilled draft if you prefer to save it yourself.

An authenticated POST to `/api/meet/calendar` includes the reviewed event, the host's own meeting link, a revision, `confirm: true` and a unique `request_id`. The active approval lasts ten minutes. Postgres holds the event until the callback, a replacement request or expiry cleanup at the next attempt. The callback consumes the state once, clears the pending content, verifies the Google address and uses an online access token for this event. It keeps no Google token. The requesting account polls `/api/meet/calendar/status` by request ID. Check Calendar before retrying an uncertain result. Sending another draft revision can create a separate event.

Run `node apps/chatserver/tests/calendar.mjs` against the disposable servers described in [ChatForm](../apps/chatserver/README.md) with test Google client credentials and `CHATFORM_GOOGLE_STANDIN=http://127.0.0.1:26556`. The fixture checks account mismatch, replay, guest addresses, time and link.

### Per-person connections on a hosted Foundation server

- `GET /auth/calendar` reports availability and the signed-in person's connection status and revision. It returns no Google credentials.
- `POST /auth/calendar/begin` accepts a fresh `request_id` and returns Google's consent URL. Only one attempt per person stays active. Each has a random state, a PKCE challenge and a ten-minute lifetime. The callback receives the authorization code once, then redirects the browser to `/auth/calendar/return`.
- `POST /auth/calendar/complete` requires the same sign-in and request ID. It returns `pending` until Google responds, then checks the grant and verified account. The refresh token is sealed with the server's existing secret key and stored per person. Access tokens stay on the server.
- `POST /auth/calendar/disconnect` requires the person's current connection revision, `request_id` and `confirm: true`. A retry cannot remove a newer connection.

The tests use stand-ins. Run `node --test --import tsx test/calendar.test.ts test/meetings.test.ts` in `apps/server` and `npm run e2e -w @foundation/client -- calendar-connect` from the root.
