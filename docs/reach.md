# Being reached

How ChatForm tells someone who isn't looking: on their devices, and by email. The rules are `packages/protocol/src/reach.ts` (one set, and `apps/chatserver/tests/reach.json` is the table both chat servers are tested against); Foundation's server keeps them in `apps/server/src/reach.ts`; the window's half is `apps/client/src/chat/reach.ts`, `ReachSetting.tsx` and `public/sw.js`.

## What tells whom

| What happened | Devices | Email |
|---|---|---|
| Someone named you, or wrote to you directly | At once if you have no window open, after 45 s if you have | After 10 minutes unread, one an hour at most, everything waiting in one |
| Someone asked you into a huddle | At once | At once if you have no window open, after 60 s if you have |
| `@channel`, `@here` | As a mention | Never |
| An agent finished what you asked it, or asks you something | As a mention, when it is finished | Never |
| Someone wrote over a bridge (WhatsApp, Instagram and the rest) | As a mention | Never |
| Slack's mirror, history brought in, a system line | Never | Never |

Reading it anywhere stops all of it. A conversation set to *Nothing* tells nothing. Quiet hours and a pause hold the devices; a huddle's call that falls inside them is dropped, since it is about now, and its email still goes.

**A window that vanished is not a window.** The chat socket asks each window every 20 s whether it is there (`beat` in `chatsock.ts`); one that doesn't answer by the next is let go, so a shut laptop or a phone without signal stops holding messages back within 40 s.

## Devices

A person adds a device by a press on it (Settings → General, or *Turn on* in ChatForm's first question, which also turns on the open window's own notifications). It is a Web Push subscription (RFC 8030, signed with this server's own key, RFC 8292).

- **A push carries no words.** It wakes the service worker, which asks `GET /api/chat/reach/waiting` as its person and shows what is still unread. Apple's, Google's and Mozilla's push services learn that a device was woken, and when.
- A device stays while the session it was added from does. Signing out there takes it off.
- Only the known push services' addresses are taken (`pushAddressOk`), over https, without redirects.
- **An iPhone or iPad** can be told only once Foundation is on its Home Screen (Apple's rule); the first question and Settings both say how.
- **The desktop app** shows its own notifications while it runs. Closed, it has no push service: turn a browser or a phone on as well.

## Email

Through [Resend](https://resend.com)'s HTTP API. It is on when three things are true, and Settings says which is missing:

1. `RESEND_API_KEY`: a key that may send.
2. `REACH_MAIL_FROM`: an address on a domain verified at Resend.
3. The server has a public https address (`FOUNDATION_PUBLIC_URL`), so a link in an email comes back to it.

An admin gives the first two in Settings → Notifications → *The server's email* (sealed, shown as set and its last four characters at most, answered only at the server's computer), or in the server's environment. *Email me a test* sends one to that admin.

An email says who and where, with one button; a person may choose to have the words in it too. It goes only to the address its reader signs in with. *Stop these emails* works from the email without signing in, and only on a press: a mail program that opens links on its own changes nothing.

**A huddle's button goes into the huddle:** the grid with its card in view, after signing in if need be. The person who asked sees how each invitation reached its person (*Told*, *Emailed*, *Seen*).

**A colleague who has never opened Foundation** is asked in by address, under the people to invite in the call's tray. Only an address that may sign in here is taken, 20 an hour a person, and pressing twice sends once.

## The team's server

`apps/chatserver` keeps the same table, routes and words. What differs there (its README, *Reaching people*): both mail settings are in its environment, never in Settings; the Resend key needs **full access**, because an email is handed over at once with the time to send it and taken back when its message is read; and a push held by quiet hours goes at the next activity after they end, since nothing runs there between requests.

## Routes

All need a person's own session (an agent's token gets 403), except the way out of the emails.

| | |
|---|---|
| `GET`, `POST /api/chat/reach` | What I chose, my devices, whether email works |
| `POST /api/chat/reach/devices`, `…/remove`, `…/test` | This device, by a press on it |
| `GET /api/chat/reach/waiting` | What a woken device shows |
| `POST /api/chat/reach/ask` | A colleague into a huddle by email |
| `GET /api/chat/messages/:id/reach` | How my own invitation reached each person |
| `POST /api/chat/reach/mail`, `…/mail/test` | The mail key and the from address (an admin) |
| `GET`, `POST /api/chat/reach/off` | The email's own way out |

## When it is tried again, and when it isn't

- **A push** that no device took because its service was busy or down is tried again after 1, 2 and 4 minutes, then left. A device its service has let go is dropped.
- **The same person calling into a huddle again** within ten minutes wakes the devices each time and is one email.
- **Read is said by the app**, for a member or not: a mention in an open channel someone only looks at, and an agent's answer that ended after they had seen its first words, both stop there.

## Checked with

`apps/server/test/reach.test.ts`, `apps/client/test/reach.test.ts`, and `apps/client/e2e/reach.spec.ts`, which runs a real browser's service worker against stand-in push and mail services on this computer. No check wakes a real device or sends a real email.
