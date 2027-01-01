# ChatForm: the architecture

> Josh, 2026-11-18: "re-build the slack and communication framework we use in the company, which includes google workspace email, WhatsApp, Instagram and WeChat … another top level function of Foundation that goes next to the Today button … conversations between humans and agents … all of the features of slack that we use on a regular basis … download the chats that we have so far … agents to be able to chat in this interface and clearly make themselves known … a robust huddle system … take those conversations into the Grid where they can be recorded and re-played … upload CAD files and projects from Vision, and then have a video conversation on them … a small time primitive, that can re-wind the clock in a certain region or section."

This is the build document: what ChatForm is, the contract between its parts, and who builds which part. The contract's types are `packages/protocol/src/chat.ts`. SPEC.md §0.9 and §3 say what was actually built and checked.

## 1. What a professional adds

- **One conversation model.** A channel, a DM, a group, a talk with an agent and a WhatsApp chat are all a *channel* with messages. Threads, reactions, files, search, unread, huddles and export work the same in every one, and are written once.
- **The server says who spoke.** A person's browser posts as that person. An agent's bearer or run posts as an agent and is drawn as one: violet, its avatar, an *Agent* mark, whom it worked for. A bridge's inbound message is a *ghost* with its service's mark. No request names its own author.
- **Nothing leaves the building without a person.** An agent may read a portal and draft a reply; sending a message to a mailbox, a phone or an Instagram account is a person's press (`requirePerson`). Same for joining a huddle with a camera.
- **History comes with us.** Slack's export zip (and, where a token allows, Slack's API) is brought in with its authors, times, threads, reactions, pins and files; brought in twice, nothing is doubled. And ChatForm can be taken out again: every channel downloads as JSON and Markdown.
- **Honest bridges.** Each service has one adapter with one state: off, needs setup (with the steps and which keys are missing), live, error. No adapter pretends. The official routes only: Gmail API, WhatsApp Business Cloud API, Instagram Messaging API, WeCom / WeChat Official Account. A stand-in adapter proves the framework in tests.
- **Channel Huddles** on the full Foundation server post a card for channel members to join. *Take it to a grid* brings the same call into a section. Members can revisit the transcript and any recordings from the card.
- **Replay** keeps available video, transcript and Grid changes on one clock. Looking back leaves the live Grid untouched. Shared Grids use [device recordings and published notes](timeline.md#shared-grid-huddles).

## 2. The parts

```
packages/protocol/src/chat.ts     the contract: types, the wire, the pure rules (mentions, unread, Slack mrkdwn)
apps/server/src/chat.ts           the store (SQLite), access, the hub (who hears what), FTS, HTTP routes (chatRoutes)
apps/server/src/chatsock.ts       /chat socket: hello, events, typing, presence
apps/server/src/chatimport.ts     Slack export zip and Slack API → channels and messages; ChatForm export
apps/server/src/chatbridges.ts    the bridge framework + adapters/ (gmail, whatsapp, instagram, wechat, standin)
apps/server/src/chatagents.ts     agents in channels: @mention → a turn that answers in the thread; tools; T3 threads as conversations
apps/server/src/huddles.ts        (extended) a huddle that belongs to a channel; agent participants
apps/server/src/replay.ts         takes: a grid's changes kept with a recorded session; the timeline; state at a moment
apps/client/src/chat/             the place: ChatForm.tsx, model.ts (store + socket), Sidebar, Timeline, Message, Composer, Thread, …
apps/client/src/chat/tabs/        Agents, Inbox (bridges), Huddles: one file per tab, each owned by its builder
apps/client/src/panels/ReplayView.tsx   the clock card on the grid
```

### 2.1 Storage (all in `chat.ts`, created at import like huddles.ts)

```
chat_channels (id pk "ch_…", kind, name, topic, purpose, created_by, created_at, archived_at,
               members_key unique nullable  -- dm/group: chatMembersKey(user ids)
               origin_service, origin_id, origin_account  -- unique together when set
               agent_json, last_seq, last_post_at, last_text, huddle_json)
chat_members  (channel_id, party_kind, party_id, name, read_seq, mentions, notify, starred, joined_at,
               primary key (channel_id, party_kind, party_id))
chat_messages (id pk "m_…", channel_id, seq, author_kind, author_id, author_json, type, text, root_id,
               created_at, edited_at, deleted_at, files_json, mentions_json, previews_json, extra_json,
               pinned, request_id, origin_service, origin_id,
               unique (channel_id, seq), unique (channel_id, author_id, request_id), unique (channel_id, origin_service, origin_id))
chat_reactions(message_id, emoji, party_kind, party_id, name, at, primary key (message_id, emoji, party_kind, party_id))
chat_ghosts   (id pk "gh_…", service, handle, name, avatar, user_id nullable  -- a ghost that is one of us
               unique (service, handle))
```

FTS: `indexDoc("chat", messageId, null, "<#channel or names> · <author>", text + file names)`; a removed message is unindexed. Search results are filtered by what the asker can see.

### 2.2 Who may do what

| | open channel | private / group / dm / agent / portal |
|---|---|---|
| read, search | anyone signed in (a `viewer` account: only if a member) | members; admins do **not** read others' DMs |
| post, react, edit own | members (posting to an open channel joins it); a `viewer` account may post where it is a member | members |
| create | members and admins, not viewers | members and admins, not viewers |
| remove a message | its author, or an admin, with `confirm: true`; the row stays (`deletedAt`), its files stay archived | same |
| archive a channel | its maker or an admin, with `confirm: true` | same |
| agents (bearer / run) | post as an agent in channels the person they work for can see; never edit or remove a person's message | same |
| send out of a portal | a person only (`requirePerson`) | |

Every write carries `request_id` (a retry returns the first result). Chat routes are not board writes: `/api/chat/` is added to `READ_POSTS` in `index.ts` and the rules above are enforced in `chat.ts`.

### 2.3 HTTP (all under `/api/chat`, registered by `chatRoutes(r)` from `index.ts`)

```
GET    /api/chat                                   → { channels: ChatChannelView[], people: ChatParty[], agents: ChatAgentRef[], online: string[] }
POST   /api/chat/channels   {kind, name?, topic?, purpose?, members?: string[], request_id}   → { channel }   (dm/group: returns the one that exists)
GET    /api/chat/channels/:id                      → { channel: ChatChannelView }
POST   /api/chat/channels/:id   {name?, topic?, purpose?, notify?, starred?}                   → { channel }
POST   /api/chat/channels/:id/join | /leave        → { channel }
POST   /api/chat/channels/:id/members   {add?: string[], remove?: string[]}                    → { channel }
POST   /api/chat/channels/:id/archive   {confirm: true}
GET    /api/chat/channels/:id/messages?before=<seq>&after=<seq>&around=<seq>&since=<ms>&root=<id>&limit=   → ChatPage
POST   /api/chat/channels/:id/messages  {text, files?: string[] (archive file ids), root?, request_id, place?}   → { message }
POST   /api/chat/channels/:id/read      {seq}      → { me }          (seq below the newest = "mark unread from here")
POST   /api/chat/messages/:id           {text}     → { message }     (edit; author only)
DELETE /api/chat/messages/:id           {confirm: true}
POST   /api/chat/messages/:id/react     {emoji, on: boolean}         → { message }
POST   /api/chat/messages/:id/pin       {on: boolean}                → { message }
GET    /api/chat/search?q=              → { hits: Array<{ message: ChatMessage, channel: {id,name,kind}, snippet }> }   (parseChatQuery)
GET    /api/chat/unreads                → { total, mentions, channels: Array<{id, unread, mentions}> }
GET    /api/chat/channels/:id/export?format=json|md        (download)
```

Files are uploaded first as today (`POST /api/files?board=chat&name=`, raw body), then named by id on the message. `board=chat` is a reserved board id the files module accepts for chat uploads.

Socket: `/chat` (ticketed like the others; add it to the Vite proxy). Server sends `ChatEvent`s; the client sends `ChatSay`.

### 2.4 The server module's surface (what the other server modules build on)

`chat.ts` exports exactly these (more is fine, these are promised):

```ts
personParty(user: UserInfo): ChatParty
agentParty(name: string, via?: string, forName?: string): ChatParty
ghostParty(service: ChatService, handle: string, name: string, avatar?: string): ChatParty      // makes or finds the ghost
createChannel(by: ChatParty, c: { kind; name?; topic?; purpose?; members?: ChatParty[]; origin?: ChatOrigin; agent?: ChatAgentRef; createdAt?: number }): ChatChannel
channelByOrigin(service: string, externalId: string, account?: string): ChatChannel | undefined
openDirect(parties: ChatParty[]): ChatChannel                                                   // dm or group, made once
getChannel(id): ChatChannel | undefined
canSeeChannel(user: UserInfo, channel: ChatChannel): boolean;  requireChannel(user, id): ChatChannel   // 404 when hidden
addMember(channelId, party, opts?: { silent?: boolean });  removeMember(channelId, party)
postMessage(channelId: string, author: ChatParty, m: { text?; files?: string[]; root?: string | null; type?: ChatMessageType; requestId?: string;
            origin?: ChatOrigin; createdAt?: number; huddle?; place?; outbound?; reactions?: ChatReaction[]; pinned?: boolean; editedAt?: number },
            opts?: { silent?: boolean }): ChatMessage           // silent: brought-in history: no events, no unread, no mention counts
updateMessage(id, patch: Partial<Pick<ChatMessage, "text" | "huddle" | "outbound" | "previews">>, opts?: { edited?: boolean }): ChatMessage
getMessage(id): ChatMessage | undefined;  pageMessages(channelId, q): ChatPage
onChatMessage(fn: (message: ChatMessage, channel: ChatChannel) => void): () => void              // after every non-silent post
publish(event: ChatEventBody, audience: { channel: string } | { users: string[] } | "all"): void // the hub; chatsock.ts delivers
setChannelHuddle(channelId, state: ChatHuddleState | null): void
```

## 3. The place

**Huddles on a Grid.** Before starting an open Huddle, press a silhouette to invite that person through ChatForm. Each invitation links to the Huddle on its Grid. Suggestions use the same order as the call tray, starting with recent pings on this device. A check marks an invited person. A private meeting uses its own invitation list. Open the shield in the bottom bar for access details or the gear for device choices. Mic, camera and transcription choices apply when you join.

**Invite an agent.** Choose a Council member or helper with a waveform badge to join with camera and mic off and invite that agent. **Show all** reveals the remaining suggestions. On shared Grids, Council members need the local desktop companion. Unmute and enable transcription to speak to them, or type a note.

**Keep or share a Huddle.** On a shared Grid, editors who join an open section Huddle get a private [device timeline](timeline.md#shared-grid-huddles). Choose **Record my media locally** before joining to include your own media. During the call, **Meeting actions** → **Save to timeline** publishes your notes, transcribed speech and agent replies to Grid members. Saving again adds new lines to your review, up to 600 lines. Other people’s notes and all recordings stay out of that publication. After leaving, choose **Previous huddles** → **Open on timeline**.

`#/chat` (place kind `chat`, `#/chat/<tab>/<channel id>`), a button beside Today in the top bar's left corner with an unread badge (mentions and DMs count; the roll-over says how many of each). ⌘K → *Open ChatForm*; Ctrl/⌘+K inside ChatForm is the quick switcher's field.

Under the top bar, a strip like Settings': **ChatForm** and four tabs. Since 2026-12-31 the strip is also the conversation's head: its name and actions stand in the same row, with search and *Open as an app* as icons at its end.

| Tab | Holds |
|---|---|
| **Chat** | The sidebar (Unreads · Threads · starred · Channels · Direct messages, each a section that folds), the timeline, the thread pane on the right, the composer |
| **Agents** | Conversations with agents: each T3 thread and Foundation agent session as a channel of kind `agent`; start one with any connected agent; the council's talk per grid |
| **Inbox** | The bridges: Mail, WhatsApp, Instagram, WeChat (and Slack's brought-in history), each with its state and its portals; setup steps when one isn't connected |
| **Huddles** | Live huddles now, and the archive of sessions: who, how long, transcript, recordings, Replay, *Open on its grid* |

The timeline: day rules, messages grouped by author within five minutes, a hover bar (react, reply in thread, pin, link, more), reactions as pills, files inline (images and GIFs as pictures, video and audio as players, CAD as the CAD card's still that turns, anything else a row with its size), link previews, edited marks, a *New* rule at the first unread, jump to newest. Composer: markdown with a small toolbar, `@` people and agents, `#` channels, `:` emoji, paste and drop files, drafts kept per channel on the device, ↑ edits your last message, Enter sends and Shift+Enter breaks the line.

Design: on tokens only, shown on `#/design` first (a **ChatForm** chapter), day and night. An agent's message is always violet-marked (`--color-agent`), a ghost's carries its service's monogram; a person's has no mark. Rows are added to DESIGN.md §5.

## 4. Work packages

One checkout, several builders: **each builder owns its files and touches a shared file only at the named seam.** Nobody commits; the lead (this session) reviews, integrates, and commits. Everyone runs `npm run typecheck` and their own tests; e2e on their own ports (above 15000). If typecheck is red in a file you don't own, say so in your report and carry on.

| # | Package | Owns | Shared seams |
|---|---|---|---|
| S1 | **Core server**: store, access, hub, socket, routes, search, unread into Today | `apps/server/src/chat.ts`, `chatsock.ts`, `test/chat*.test.ts` | `index.ts` (`chatRoutes(r)`, `READ_POSTS`), `sockets.ts` (`/chat`), `search.ts` (source `chat`), `files.ts` (`board=chat`), `today.ts` (a `message` focus kind) |
| C1 | **The place**: button, tabs, sidebar, timeline, composer, threads, reactions, files, search, switcher, unread badge | `apps/client/src/chat/**` (except `tabs/`), `e2e/chatform.spec.ts`, `test/chat-*.test.ts` | `lib/place.ts`, `shell/Shell.tsx`, `shell/TopBar.tsx`, `shell/CommandBar.tsx`, `vite.config.ts`, `design/DesignPage.tsx`, `protocol/design.ts`, DESIGN.md |
| I1 | **History**: Slack export zip, Slack API pull, ChatForm export, the import screen | `apps/server/src/chatimport.ts`, `scripts/chat-import.mjs`, `test/chatimport.test.ts`, `apps/client/src/chat/tabs/History.tsx` | `index.ts` (routes), Inbox tab mount |
| B1 | **Bridges**: framework, four adapters, stand-in, webhooks, drafts and a person's send, Inbox tab | `apps/server/src/chatbridges.ts`, `src/bridges/*`, `test/chatbridges.test.ts`, `apps/client/src/chat/tabs/Inbox.tsx` | `index.ts` (routes), `config.ts` |
| A1 | **Agents in chat**: mentions start a turn that answers in the thread, tools, MCP, T3 threads and sessions as conversations, avatars, Agents tab | `apps/server/src/chatagents.ts`, `test/chatagents.test.ts`, `apps/client/src/chat/tabs/Agents.tsx` | `tools.ts` (chat tools), `agent.ts` (a `chat` context), `index.ts` |
| H1 | **Huddles in channels**: start, join, the card, screen share, agent participants that speak, take it to a grid, Huddles tab | `apps/server/src/huddles.ts`, `apps/client/src/lib/huddle.ts`, `panels/HuddleView.tsx`, `shell/HuddlePip.tsx`, `apps/client/src/chat/tabs/Huddles.tsx`, `chat/HuddleCard.tsx` | `sockets.ts`, `index.ts` |
| R1 | **Replay and the clock**: takes, the timeline, the section as it was, the clock card, CAD and Vision files in a channel, the whole scenario end to end | `apps/server/src/replay.ts`, `apps/client/src/panels/ReplayView.tsx`, `apps/client/src/chat/CadAttachment.tsx`, `e2e/chatform-scenario.spec.ts` | `boards.ts` (an update hook), `protocol/index.ts` (panel kind `replay`), `tools.ts` |

Order: S1 and C1 first, together. Then I1, B1, A1 and H1 side by side. Then R1 and the scenario.

## 5. What shows it's right

- Two browsers, two people: a message, a thread reply, a reaction, an edit and a file each reach the other without a reload; unread counts and the badge agree with the server; a viewer account can't make a channel; a DM is invisible to a third person and to an admin.
- A real Slack export (the fixture in `apps/server/test/fixtures/slack-export/`, and Josh's own zip when he has it) comes in whole, twice, with nothing doubled; its threads, reactions, pins and mentions read the same as in Slack.
- An agent mentioned in a channel answers in the thread as itself, with its avatar, through the scripted runtime in tests and a real turn once.
- A stand-in bridge: an inbound webhook makes a portal and a ghost; an agent's draft does not leave; a person's press sends it; a bearer's press is refused.
- The scenario: a STEP file dropped into a channel, a huddle started on it by two people, taken to a grid, recorded, ended; the clock card replays it: videos seek together, lines light as they were said, the section shows the card that was added halfway only after halfway.
- `npm test`, `npm run typecheck`, the e2e specs, `#/design` day and night, evidence in `docs/evidence/2026-11-18_chatform/`.

## 6. As built: the core server (S1, 2026-11-18)

What differs from, or adds to, §2. Builders after S1 read this before `chat.ts`.

**Routes.** `GET /api/chat/threads` → `{ threads: [{ root, channel: {id,name,kind} }] }` (threads the asker started or replied in). `DELETE /api/chat/messages/:id` returns `{ message }` (the stub) and also takes `?confirm=true`. Archive, leave and members return `{ channel }` (`null` when the asker can no longer see it). Creating: `members` are user ids or `agent:<Name>`; `dm` or `group` is decided by the head count; `kind: "agent"` needs `agent: {name, via?, session?}`; `kind: "portal"` is refused over HTTP (bridges call `createChannel`). Open and private names are unique among unarchived channels over HTTP (409); `createChannel()` from server code does not enforce it. `join` is for open channels and never for a viewer account (a member adds them). Renaming is the maker's or an admin's; topic and purpose any non-viewer member's.

**Who is speaking.** `requestParty(req, body?) → { user, party, person }`: a person's session is that person; an agent-kind bearer or the service token is an agent, named by the `X-Foundation-Agent` header or the body's `as` (`X-Foundation-Agent-Via` sets `via`), working for the session's user (`forName`). A person's request ignores `as`.

**Messages.** Paging without `root` returns top-level messages only; with `root`, the thread, its first message first. `since` is made-or-changed since. `limit` 50, at most 200. A post with `place` is `type: "link"`. `mentions` holds user ids, `"agent:<Name>"` for an agent, `"channel"` and `"here"`. Every message in a dm, group, agent or portal channel is a mention for the others in it. Posting marks the channel read for the author; posting or reacting in an open channel joins them (a "joined" system line). Replies and system lines have a `seq` and count as unread (`lastSeq − readSeq`). A repeated `requestId` (per channel and author) or `origin` (per channel) returns the first message. Silent posts (history) send nothing, count nothing, notify no listener.

**Ghosts.** `ghostParty` returns the *person's* party when the ghost row has `user_id` set (a ghost that is one of us).

**Events.** `hello` has `rev: 0`; a `presence` follows it. A thread reply sends `message` and a `message-changed` for its root. `read` goes to the person concerned, all their windows. Removal from a non-open channel sends them `channel-gone`. Typing is throttled to one per 1.5 s per person, channel and thread, and is not echoed to the typer.

**More exports.** `CHAT_BOARD = "chat"`, `SYSTEM_PARTY`, `channelView`, `removeMessage`, `react`, `pin`, `setRead`, `ensureGeneral`, `registerChatAgents(fn: () => ChatAgentRef[])`, `knownAgents`, `resolveMentions`, `onPublish`, `onlineUsers`, `canSeeChatFile`, `searchChat`, `unreadsFor`, `chatFocus`, `exportChannel`, `exportMarkdown`, `linkPreview`.

**Files.** Uploads go to board `chat`. A chat file opens for its uploader and for anyone who can read a message (not removed) that carries it; admins get no exception. A message may carry the poster's own chat uploads, chat files they can already see, or files from boards they can see.

**Search and Today.** Chat rows are indexed with `board_id = "chat"`; ⌘K filters them per person. Today's focus kind is `"message"` (id `message:<channel>`, href `#/chat/chat/<id>`): mentions anywhere, and unread in a dm, group or agent conversation.

**Admins** do not read private channels they are not in (nor DMs), so they cannot moderate them either.

## 7. Third pass: agent accounts, sharing, saved, a conversation's files (2026-12-12)

> Josh, 2026-12-12: "allow the agents to create accounts and let you speak with them in there, see what other features from modern chat clients we are missing and add them, especially in the sharing of files and information, or being able to drop primitives into chat dialogs in the grid and for it to be shared and pushed to the channels."

The types are in `packages/protocol/src/chat.ts`. What the pass decided:

- **An agent account is a row, not a request.** `ChatAgentAccount`: a name, the runtime it runs on (`via`), what it is for (`about`), a face. It joins the agents that can be talked to, so it is in the new-message picker, @mentionable and has a profile. Its turns run on its runtime as that runtime's turns always have, with `about` given to it as who it is. A person makes one; an agent may **propose** one (a message of type `account`, from the `chat_propose_account` tool), and it exists only once a person in that conversation presses *Create*. An agent account is never a person: it has no session, no sign-in and no users row.
- **A card shared to a conversation is a copy the server takes.** A link message that names a card carries `place.card` (`ChatCardShare`): its kind, name, a note's words, a table's first rows, a picture or clip. The server reads it from the grid's own document when the message is posted, for a poster who can see that grid, and drops any `card` a request sends. A member of the conversation who cannot see the grid still sees the copy (that is the point of sharing), and its picture opens for them; the place itself still opens the grid only for those who can see it.
- **Sharing goes to several conversations at once.** `POST /api/chat/share` (`ChatShareRequest`): a card (`place`) or a message (`message`, kept as `forwarded`, with the original's files), with words of the sharer's own, posted in each target as if the sharer had written there. A message is forwarded only by someone who can read it, and a forward is a copy: removing the original does not reach into it.
- **Saved for later** is per person (`chat_saved`), and lists only what they can still read.
- **A conversation's files** are listed newest first (`GET /api/chat/channels/:id/files`), from messages not removed, to those who can see the conversation.
- On a chat server of its own (not Foundation's), sharing, saved and the files list are there only when it lists `share`, `saved` and `files-list`; agent accounts are Foundation's only.

**As built (server).**

```
POST /api/chat/share                    ChatShareRequest → { messages }   every target checked before any post; request id per channel "share:<request_id>"; 404 an unreadable source, 409 a removed one; only text and link messages forward
POST /api/chat/messages/:id/save        {on}  → { message, saved, savedAt }   a person only
GET  /api/chat/saved                    → { saved: ChatSaved[] }
GET  /api/chat/channels/:id/files       ?before=<seq>&limit=<≤100, 60> → { files: ChatFileEntry[], more }   a message's files never split across pages
POST /api/chat/agents                   {name, via, about, character?, request_id} → { account }   a person's own session, never a viewer
POST /api/chat/agents/:name/profile     {about?, via?, character?}   its maker or an admin
POST /api/chat/agents/:name/archive     {confirm: true}              its maker or an admin; its conversations stay
POST /api/chat/messages/:id/account     {create, request_id}         a person in that conversation; 409 when the name was taken meanwhile
tools: chat_share (a card or a message, as the agent, within what its person sees), chat_propose_account
       chat_ask (a question to the person it works for, with up to a few answers to press; agent-harness.md)
```

The card copy is `chatcards.ts` (`cardShare`, `cardFromBoard`, table cells as their computed values); `placeFrom` in `chat.ts` reads a place field by field. A card's picture or clip is kept only when it is a file of that same grid (or of none), recorded in `chat_card_files`; `GET /files/:id` opens it for a reader of a message that carries it (`canSeeCardFile`), for reading only: archiving a grid's file still needs the grid. Account names are unique across archived ones too, never a person's first name and never `here` or `channel`. Accounts are `chataccounts.ts` and list in `chatAgents()` as kind `account`; their `about` reaches the turn through `accountBrief`.

## 8. A window for ChatForm (2026-12-30)

### Windows setup

On a new interactive installation of Foundation, the Windows setup wizard offers an unchecked ChatForm option. The EXE asks on the welcome page. The MSI asks after folder selection. This adds desktop and Start menu shortcuts to the same installed executable, with only the argument `--chatform`. A silent update adds no prompt. From the running window you can choose **Pin to taskbar**. People who skipped setup can use **Open as app** from chat or **Open ChatForm** from the tray.

The first ChatForm launch keeps the main window hidden. A second launch shows the same conversation. Foundation owns updates and the tray. The ChatForm window uses its own icon, Windows app ID and relaunch command. The two windows share the local origin. A sign-in change prompts a session check. On Windows the two windows coordinate sounds and notifications with a short-lived per-message lock when Web Locks are available.

Only the main window can request a conversation path. ChatForm can ask Foundation to come forward, open general settings or go to a grid, section or object by ID. The command accepts no URL, tokens, card body or executable argument. Access to the grid is still checked by Foundation.

### Browser installation

On Foundation, **Open as app** opens `/chatform/index.html#/chat` with the current conversation or thread when possible. In Edge or Chrome on localhost or HTTPS, choose **Install**, then right-click the running ChatForm icon and choose **Pin to taskbar**. The web app has its own manifest identity, launcher icons, unread badge and shortcuts. Foundation still serves the app. Keep the desktop host running when using its localhost address. A browser profile separate from the desktop webview can require its own sign-in. The installer and pin are the person's choices.

The two windows use the same ChatForm components and server selection. In the same browser profile and origin they share sign-in, sign-out, the last channel and drafts. Drafts are text only, keyed by server, person, conversation and thread. Editing in two windows keeps the most recent change. A login return carries only a checked chat path or grid identifiers and expires after ten minutes. Notifications prefer the open conversation window.

### The people in a huddle

The sign-in group, invitation row, ring and camera-off tiles share one model. To regenerate the neutral lighting and silhouettes from the three-dimensional shapes, run `node --experimental-strip-types scripts/huddle-clay.mjs`. The 3D surfaces join the shoulder and upper arm before projection. The arm turns at the same elbow used in the sculpt. The hand follows a little later. CSS supplies the person's colours and expressions and respects reduced motion. The legacy Beta figures are unchanged.

### Joining

At local ChatForm sign-in, click anywhere on **Join the Form Industries team** or use Tab and Space. The check mark shows the pending choice. The browser redirect saves it before navigating. A desktop sign-in or an email sign-in applies it when sign-in succeeds. A separate custom server keeps its own setting. To change it later, go to **Settings → General**. Use the team Google account. The ChatForm menu explains how to join this server. Copying instructions grants no access and sends no invitation. The profile button opens the huddle portrait editor. It offers eight colours from navy through sky and gold through pale yellow. Eyes, glasses and the swatch check use light ink on the blues and navy on the lighter colours. Uploaded profile pictures stay as saved. **Use avatar** on Foundation uploads a PNG as the person's profile picture, and **Skip** preserves the old one. A separate chat server keeps the selected look on this device for its own signed-in person only.

### Questions

On Foundation, open **More** in a joined open or private channel and choose a ready agent. The membership update saves the choice in `chat_members.listener_json`. Only this member receives the preference event. Leaving removes it. A new top-level question ending with ? or ？ shows who would see the recent messages and offers **Skip once**. Sending includes the selected agent reference. The server checks the person's session, membership, request ID and current runtime against the stored choice before using the existing mention and thread path. A stale or unavailable selection fails the send. Explicit mentions take precedence. There is no audio capture, polling for questions, or turn from edits, history, bridges, agent messages or replies. The separate Form Industries chat service does not run these Foundation agents.

### A place on the grid

`GET /api/chat/grid-preview?board=<id>&focus=<id>` reads as the person who presses **Preview here** or **See latest**. Omit focus for a grid outline. The Foundation server checks access, reads the current document or reconstructs a closed one in memory, and returns a bounded card or outline with private, no-store caching. Missing and inaccessible destinations have the same response. The result stays local to the reader. The original shared copy is still used for forwards and dragging. **Open in Foundation** frames the card or section, keeping a separate chat window open. On a separate chat service the relative grid reference assumes both people use the same Foundation server.
