# The agent harness

How an agent gets a seat on a council, runs, shows its work, and reaches the grid's tools. The contract for `apps/server/src/agent.ts`, `agentkinds.ts`, `codemode.ts`, `mcp.ts` and the council's client.

## 1. Kinds of agent

What a seat is comes from the server's own knowledge of it, never from a request. `AvailableAgent.kind` and `PostedAgent.kind` say which:

| kind | key | Runs as | Who pays | Reaches the grid by |
|---|---|---|---|---|
| `claude-account` | `claude` | Claude Code (`claude -p`) started by the Foundation server on its computer, on that computer's Claude sign-in | the Claude plan signed in there | Foundation's MCP |
| `claude-api` | `claude-api` | Foundation's own loop on the Anthropic Messages API | the API key an admin stored (encrypted at rest, never returned or logged) | the tool surface directly |
| `claude-federated` | `claude-fed` | the same loop, with a short-lived token exchanged from the organization's identity provider | the organization's Anthropic workspace | the tool surface directly |
| `openai-api` | `api:openai` | Foundation's own loop on OpenAI's Chat Completions API (ChatGPT's models) | the OpenAI key an admin stored | the tool surface directly |
| `gemini-api` | `api:gemini` | the same loop, on Google's Gemini API (its OpenAI-compatible endpoint) | the Gemini key an admin stored | the tool surface directly |
| `kimi-api` | `api:kimi` | the same loop, on Moonshot's Kimi API | the Moonshot key an admin stored | the tool surface directly |
| `amazon-api` | `api:amazon` | the same loop, on Amazon Bedrock's runtime endpoint (`bedrock-runtime`, `/openai/v1`) in the region an admin picks: Ergo, Amazon's open-weight model, by its inference profile (`global.amazon.ergo-1.0`, `us.amazon.ergo-1.0`) | the Bedrock API key an admin stored | the tool surface directly |
| `t3` | `t3:<id>` | a separate harness: a T3 Code session Foundation's T3 host starts (Claude Code, Codex, Antigravity, Kimi, DeepSeek, local models) | whatever that T3 agent is signed in to or keyed with | Foundation's MCP, for Claude-driven agents only |

A Claude Code session a person runs themselves (a terminal, the desktop app) is none of these: it is an **MCP client**. It connects with a token the person mints (§4) and acts as that person's agent.

The desktop checks Claude Code on the computer running Foundation’s local server. On Windows the default
command looks on PATH, then in `%USERPROFILE%\.local\bin\claude.exe`. A failed check expires after 15 seconds.
A [shared council](shared-grids.md#shared-councils) cannot check that installation or use its sign-in.

### Routes (all need a signed-in person; changes need an admin)

- `GET /api/agents/claude` → `{ account: { installed, version?, signedIn: true | false | "unknown", why? }, api: { configured, source: "stored" | "env" | null, last4?, model }, federated: { configured, why? } }`
- `PUT /api/agents/claude/key` `{ key }` → checks the key against Anthropic's model list before storing it. `DELETE … { confirm: true }` forgets it.
- `GET /api/agents/claude/models` → `{ models: [{ id, name, created? }], source: "live" | "builtin" }`, newest first.
- `PUT /api/agents/claude/model` `{ model }` → the default for `claude-api` seats; a seat may carry its own `model`.
- `GET /api/agents/available` gains `kind` and, for each agent, `runs` (one sentence: where it runs and who pays). It always lists `claude`, `claude-api` (`model`: the default) and `claude-fed`, each `ready` or with its `why`. A `claude-api`/`claude-fed` seat carries no `model` of its own when seated, so it follows the default.
- `GET /api/agents/claude/federation` (admin) → `{ federated: { configured, source: "stored" | "env" | null, why?, organizationId?, federationRuleId?, serviceAccountId?, workspaceId?, identityTokenFile? } }`. `PUT …` `{ organizationId, federationRuleId, serviceAccountId?, workspaceId?, identityTokenFile }` sets it; `DELETE … { confirm: true }` forgets it. Ids and a path only: the identity token is read from that file (the identity provider keeps it fresh) on each exchange, and exchanged at Anthropic's `/v1/oauth/token` (jwt-bearer; the SDK's `oidcFederationProvider`) for a bearer held in memory until it nears expiry. The server's `ANTHROPIC_FEDERATION_RULE_ID` / `ANTHROPIC_ORGANIZATION_ID` / `ANTHROPIC_IDENTITY_TOKEN_FILE` (or `ANTHROPIC_IDENTITY_TOKEN`) / `ANTHROPIC_SERVICE_ACCOUNT_ID` / `ANTHROPIC_WORKSPACE_ID` count as source `"env"`.
- `POST /api/agent` names its seat by `seat` (the seat's id) or `as` (the name it goes by); the run's runtime is that seat's kind (`claude` → subscription, `claude-api` → api, `claude-fed` → federated); a `runtime` in the body is not read. No seat: the server's default (Claude Code when it's installed, else the API key, else federation). A T3 seat → 409 (ask it through `/api/t3host/threads`).
- `ANTHROPIC_BASE_URL` points the API runtimes, the model list and the token exchange at a stand-in (tests).

### Models from other labs (2026-12-02, `vendors.ts`)

ChatGPT, Gemini, Kimi and Amazon run as kinds of their own (above), on the vendor's API, through `runVendor` in `agent.ts`: the same system prompt, board context, tools (`apiTools` as Chat Completions functions, each call through `runTool` with the run's own context) and silence watchdog as Claude on the API; not streamed. A vendor seat reaches only its vendor, on the key the server holds, and never falls back to another vendor or to Claude. Keys follow Anthropic's: sealed, never returned (last four at most), never logged (the audit names `api:<vendor>`), never in a URL or a child's environment.

- `GET /api/agents/vendors` → `{ vendors: [{ vendor, label, company, configured, last4?, model, region?, keyPage, keyHint }] }`.
- `PUT /api/agents/vendors/:vendor/key` `{ key, region? }` (admin) → checked against the vendor's `/models` first (Amazon's: Bedrock's ListInferenceProfiles, with the same key); on success the default model becomes the best one the key can use. `DELETE … { confirm: true }` forgets it.
- `GET /api/agents/vendors/:vendor/models` → `{ models: string[], source: "live" | "builtin" }` (chat models only). `PUT …/model` `{ model }` (admin) sets the default; a seat may carry its own (`POST /api/boards/:id/agents` `{ model }`, one of that vendor's).
- `FOUNDATION_VENDOR_BASE_<VENDOR>` (loopback only) points a vendor at a stand-in (tests).

### A model on this computer (2026-12-24, `vendors.ts` `local`)

Kind `local-openai`, agent key `local`: Ollama, LM Studio, llama.cpp or anything else that speaks Chat Completions, on the server's own computer or its private network. It runs through `runVendor` like the labs, with the same prompt, tools and gates; it has an address where they have a key, and it costs nothing. It is offered (grids, ChatForm's `@local`, agent accounts) only once an admin has connected it.

- `GET /api/agents/local` → `{ local: { configured, model, address? }, models }` (`address` to an admin only).
- `PUT /api/agents/local` `{ address }`: an admin, in person, at the server's computer (`network.ts` LOCAL_ONLY), and never on a hosted server. The address is `localhost` or a loopback or private number (`localAddress`): no other name, no link-local, no sign-in or query in it. It is asked for its models first, redirects are not followed, and what answered is told by its status alone. It is checked again each time it is used, and nothing in an ask can name another.
- `PUT /api/agents/local/model` `{ model }` sets the default; `DELETE /api/agents/local` `{ confirm: true }` forgets it, and its seats stop.
- It is given four times the usual silence (a model may have to be read off the disk first). `<think>` text a server leaves in an answer goes to the run's reasoning, never to the answer. A call that comes without an id, or with its arguments as an object, is taken.
- A model needs to be able to call tools, and a context of 16,000 tokens or more: Ollama cuts a longer prompt short without saying so (`OLLAMA_CONTEXT_LENGTH`).

A turn that breaks off on any of these APIs now costs only itself: what the seat remembers is written when a turn ends well.

### Claude on the API, between asks (2026-12-24, `apihistory.ts`)

- The default is **Claude Opus 5.6** (`claude-opus-5-6`). Anthropic serves it only to organizations that keep 30 days of data; one with zero data retention gets a 400 and picks Opus 5.5 in Settings → Agents.
- A conversation is kept with what it was said under (the model, the mode, the system prompt). While that is the same it is sent back untouched, reasoning included. When any of it changes the reasoning is taken out first, since Anthropic refuses reasoning replayed under other words; what was said and what the tools answered stay.
- A run that was stopped keeps what it had done, less a tool call nobody answered, so the next ask goes on from there. A refusal, or a request Anthropic calls malformed, puts the conversation back as it was before that ask, so one bad turn can't fail every turn after it.
- The oldest whole turns go first past 40 messages. The conversation is marked for Anthropic's prompt cache, and the tokens read from it are in the count a run shows.

### An agent in ChatForm (2026-12-24, `chatagents.ts`, `chat/AgentTurn.tsx`)

A reply carries the turn behind it (`ChatMessage.turn`: who asked, what they asked, and whether it is working, done, stopped or failed), the server's to say. So on the message itself:

- **Stop** while it works: whoever asked, or anyone in the conversation (`POST /api/chat/agents/turns/:id/stop`).
- **Ask again** once it was stopped or failed: whoever asked, once (`POST /api/chat/messages/:id/again`). Nothing is said in their name; the same message is asked again.
- **Every connected agent can be asked in chat.** ChatForm lists and mentions Foundation's Claude on whichever of its three ways this server runs it (a hosted server may have only a key), and each vendor an admin has stored a key for (`api:<vendor>`, kind `vendor`). A vendor's agent, and an account made on one, runs on that vendor only: with its key gone it says it can't answer, and never falls back to another model.
- **An answer to press.** `chat_ask` lets an agent ask with 2 to 5 choices. A person's press (`POST /api/chat/messages/:id/answer`) posts the choice as that person's own message, which is what starts the agent again. The first answer stands. An agent's token can press none of these.
- A finished answer, or a question, is a notice for whoever asked: the bell, the window, their devices ([reach.md](reach.md)), never an email. A reply cut off by a restart says so when the server is back.

## 2. A run, as others see it

A run is a crew member on the grid's awareness (`CrewState.crew`). Beside `doing`, it carries:

- `plan`: `CrewPlan | null` — the goal and at most 8 steps (`pending | active | done`), from `set_plan`.
- `thought`: the latest of its reasoning, at most 200 characters.
- `started`: when the run began.

So the card over an agent's head is the same for everyone on the grid. The asker's stream (`AgentEvent`) also carries `{ type: "thinking", text }` with the reasoning in full, kept in the run's transcript.

A run that says nothing for `FOUNDATION_AGENT_SILENCE_MS` (90 s) ends with an `error` that names the likely cause (the sign-in has expired, the CLI is waiting on a prompt) and what its error output said. The clock stops while one of Foundation's own tools is running for it (a person's Run press is our silence, not the model's). A lost sign-in on Claude Code's error output is said at once; a Foundation MCP that Claude Code reports `failed` stops the run (it would otherwise only talk).

**What the grid never sees.** From the moment a run calls a tool that reads beyond the board (`PRIVATE_READS` in `crew.ts`: chat_read, chat_search, chat_channels, slack_read, search, flowform, huddle_transcript, replay_timeline, today, read_file, places, bring_file, browser_read, browser_tabs, browser_downloads, desktop_screenshot, find_images, read_repo, find_repo, company, read_collection, call_app_tool, app_tools), directly or as an inner call of `run_code` (each goes through `runTool`, which names its step to the crew), its presence's `thought` is cleared and stays empty until the run ends. `doing` carries no free text of the model's own (a `focus` note reads "pointing it out"), and `bring_view` loses its note. Its status still says it is thinking. The full reasoning goes on only to the asker's own event stream and the run's transcript. A DM's words, or the model's thoughts about them, reach only the DM's members. `read_timeline` (a grid's timeline as lines, `READ_TOOLS`; apps/server/src/timeline.ts) is not in `PRIVATE_READS` because most of it is the grid's own, but when its answer carries a conversation's words or an agent's answer it marks the run private itself (`markPrivate`); and a run's own answer on the timeline follows the same flag: shown to the grid only if the run never went private.

`doing` goes "reading the ask" → "thinking" (and "writing its answer" as words come) → a line per tool step. `thought` is written at most every 250 ms and cleared when the run ends. Claude Code is run with `--include-partial-messages --thinking-display summarized` (2.1.331; without the latter a `-p` run's thinking arrives empty); a CLI that rejects them is run again without. The API runtimes ask for `thinking: { type: "adaptive", display: "summarized" }` (4.7+/5.x), adaptive on 4.6, a budget on older models.

### The work trail (2026-11-26, `worktrail.ts`)

Every tool call a crew member makes (a Foundation run or a T3 thread with board tools) is recorded with:

- its cursor's words;
- the section and card it touched;
- whether it worked, and how long it took;
- its arguments and a line of its answer, for the asker only.

A Foundation run also keeps its reasoning and its words, for the asker only. A T3 thread's folder is watched for the files it writes, by path and size. `GET /api/boards/:id/trail` gives anyone who can see the grid its shape; once a run has read beyond the grid (`PRIVATE_READS`), others see neither step words nor card or file names. `concurrent_work` (a read tool) tells an agent who else is at work on the grid, where, and on which cards and files, without their words; a T3 agent's brief asks it to call that tool before changing anything. The client draws all of this in `apps/client/src/trail/`, the grid behind the grid (SPEC §0.23).

## 3. Code mode

Two tools on the one tool surface (`apps/server/src/codemode.ts`), both in `READ_TOOLS`:

- `search_tools { query, limit? }`: the best matches (token scoring over names, descriptions and argument names; `limit` 1–20, default 5) as `{ matches: [{ name, description, signature }], more }`. `signature` is a TypeScript declaration printed from the tool's input schema (`add_table(args: { section?: string; name: string; … }): Promise<unknown>`). An empty query gives `{ categories: [{ name, count, tools }], top }`. `toolApiDts()` gives the whole surface as one `.d.ts`.
- `run_code { code, request_id? }`: the script is the body of an async function. Inside, `foundation.<tool>(args)` (every tool but `run_code`) returns a promise of that tool's result as JSON, and a failed call rejects with the tool's own message; `console.log` is kept. Returns `{ result, logs, calls: [{ tool, ok, summary }] }`, or on any failure `{ error: { message, line? }, logs, calls }` with what ran before it (never a thrown error).

**The sandbox.** Each script gets a worker thread of its own (`codemode-worker.mjs`, empty environment, no loaders) holding a fresh WebAssembly instance of QuickJS (`quickjs-emscripten-core` with the release-sync variant: no asyncify). Inside: no `require`, `process`, `fetch`, timers, `import()`, filesystem or network; the host functions are closed over by `foundation` and `console` and never left on the global. Only JSON strings cross, both ways; a tool's picture (`_image`) is left out. Limits: 20 s from when the script starts (an interrupt inside, and the worker is terminated at the deadline; loading the sandbox is not the script's time, and has 60 s of its own), 32 MB of QuickJS heap, 256 KB of QuickJS stack, 40 tool calls, 64 KB of code, 256 KB of result, 1 MB per tool answer, 200 log lines, 4 scripts at once per server and 2 per person (past either, a `busy:` refusal). At the deadline no new tool call starts, and the answer (and the script's slot) waits for the calls already running, up to 10 s more; past that the error names each call still running, since its change may land after the answer. A loop never holds up the server: it spins in its own thread. `node scripts/measure-tools.mjs` measures the tool lists.

**The rules hold inside.** Every inner call goes through `runTool` with the caller's own `ToolCtx`: the board is the caller's, a viewer's writes are refused (so a viewer may call `run_code`, and reads), the external-send gate and an agent's `asked` rows are the tool's own, deletes still need `confirm`, and each call is audited and in the board's activity under the caller's name as it would be alone. The routes' person-only actions (`requirePerson`) aren't tools, so no script reaches them. `run_code` is itself one audit row (its arguments' hash and length, never the code).

**Idempotency.** `runTool` replays a `request_id` only for the same tool (and, for `run_code`, the same script: its key carries the code's hash). Inside a script, a call with no `request_id` of its own gets `<outer>:<hash>:<n>` (the script's id, the first 12 hex of its code's sha256, the n-th call in call order), so re-running the same script doesn't write twice, and a changed script under the same id is a new request that never takes another script's results for its own. A script that succeeded replays its result; one that failed is not replayed: it runs again, and the writes that landed the first time return their first result.

`/mcp?…&mode=code` lists only `CODE_MODE_TOOLS`: `search_tools`, `run_code`, `read_board`, `read_card`, `set_plan`, `point_at` and `bring_view`; a direct call to any other tool is refused with a sentence pointing to `run_code`. Without `mode` nothing changes. `GET /api/capabilities` says `codeMode: true`.

**Foundation's own runs.** `FOUNDATION_AGENT_TOOLS` (`all` by default, or `code`) decides whether a `claude-account` run's MCP address carries `&mode=code`, and whether the API loop is given every tool or only the code-mode ones. `read_card` is among those because reading one card in full is a single read the model needs to see before it decides anything, and going through `run_code` for it costs a round trip. The default stays `all`: on a real one-write turn, code mode was correct but slower and wrote more (docs/evidence/2026-11-24_council-harness/REAL-TURN.md).

## 4. A council in dialog (2026-12-05, `councilsession.ts`; the shape is protocol `council.ts`)

A person's one press starts a **session**: the council's seats work one ask in a fixed method, each turn a run through `startRun` exactly as a council line's (the seat's kind, model and credentials as the server knows them; a `runtime` or `kind` in the body is not read).

**Roles.** `PostedAgent.role` is `lead | challenger | builder | reviewer` (absent: builder), set when seating (`POST /api/boards/:id/agents` `{ role?, alias? }`; an alias is the seat's own name, refused when another seat on the grid goes by it) or changed by `POST /api/boards/:id/agents/role` `{ place, seat, role }`. Both are an editor's change. `seatsFor` casts a session when it starts: one lead (the first seat when none has the role), every challenger, every builder, one reviewer; the acting lead plays nothing else.

**Phases** (`PHASES`, a table; `nextPhase` is the state machine over it): frame (lead) → challenge → revise (lead) → build (every builder at once) → review → at most one rework (builders) and review again → consolidate (lead) → done. A phase with no seat for its role is a `skipped` turn that says so. Only build and rework change the grid: every other turn's run is a `councilTurn: "reads"` crew member, and `runTool` refuses it any tool that writes ("This turn only reads"), inner `run_code` calls included. No turn calls in help. The frame names one proof someone other than the council could run (`Proof: …`), kept as the session's `proof`; the revise turn answers each objection `Accepted:` or `Rejected:`, and the rejected ones are kept as `disputed` and shown at the end; the review ends with a fenced json verdict (`score`, `sendBack`, `reasons`, `proofRun`, `proofResult`, `proofPassed`), read leniently (unreadable: no score, no send-back).

**Bounds.** `maxTurns` 3..12 (default 8) counts every run the session starts, failed or stopped ones too; the sheet and `GET …/sessions` (`plan.runs`) say the number before the press. A rework is taken only if it, its review and the consolidation still fit. The session ends at its bound, on Stop (the starter or an admin), when a lead turn fails, or at `FOUNDATION_COUNCIL_MAX_MS` (30 minutes). A T3 seat's turn is skipped: its thread can't be counted, stopped or read back. One running session per place; a server restart marks running sessions `stopped` ("the server restarted").

**Privacy.** A turn's words reach others by `answerFor`. A turn given an earlier turn's words that were withheld from the grid is marked private before it starts (`markPrivate`), its ask isn't shown on the timeline, and its proof, rejected objections and review reasons are withheld with it.

**Routes.** `GET /api/boards/:id/council/sessions?place=` (anyone who can see the grid) → `{ sessions, plan: { cast, runs, maxTurns } }`; `GET …/sessions/:id`; `POST …/sessions` `{ place, ask, maxTurns?, request_id }` (a person at their browser who may change the grid: `requirePerson`; no agent bearer, service token or timer); `POST …/sessions/:id/stop`. The ask is kept as a council line; the Council tab shows the session under it, read again every 2.5 s while it runs.

## 5. Connecting an MCP client

`POST /api/agent/token` (a person) mints a 7-day token. Then, for Claude Code:

```
claude mcp add foundation --transport http "<server>/mcp?board=<grid>&mode=code" --header "Authorization: Bearer <token>"
```

The token is shown once, is stored hashed and never travels in a URL.

An agent bearer may go by a name of its own: `?as=<name>` on `/mcp` or on `POST /api/boards/:id/tools/:name`. It is a label: the cards it makes carry it as `createdBy`, its activity lines and the grid's workers use it, and the timeline keeps it as a claim beside the session's own name ("<person>'s agent"). A person's own call, and a crew run, ignore it (`goingBy` in `tools.ts`).

## 6. Kept grids and swarms (2026-12-09, `keptgrids.ts`; protocol `kept.ts`)

A grid can be kept as a file (`docs/grids/<name>.grid.json`) and opened again as a new grid; docs/grids/README.md has the shape and the commands.

- `keep_grid` (a read tool, in `READ_TOOLS`) and `GET /api/boards/:id/kept` give the grid as a `KeptGrid`: tracks, sections, cards with their words and cells, wires, `builtBy` (names), `files` (ids). Nothing else of the board document, and nothing outside it.
- `POST /api/grids` `{ grid, name?, request_id }` opens one as a new grid. It needs `request_id`, refuses a view-only account, rebuilds every card from the fields a kept grid has (a malformed one is dropped and counted), and stamps `placed` only from a person's own session (an agent's opening stamps no one).
- A swarm runs on a stage (`scripts/swarm-stage.mjs`): its own no-spend server and client on chosen ports, data outside the repository, one grid, and one agent token per agent, each calling the HTTP tools with its own `?as=` name. `scripts/swarm-film.mjs` films the grid as a viewer; `scripts/swarm-example.mjs` is a three-agent build with no model. Tests: `apps/server/test/kept-grids.test.ts`.

### Seats for agents run elsewhere (2026-12-22, `guestseats.ts`)

An agent that calls the tools from outside (a bearer or MCP, going by `?as=<name>`) used to share one ring with every other agent on that token. With `take_seat` it joins the crew as itself: its own cursor and colour, a row in the crew's list with Follow, its plan, and a span on the timeline.

- **Who it is stays the server's to say.** The actor on every event is "<person>'s agent"; the name it goes by travels beside it as a claim (`data.as`, `claimed: true`). A person's name on the grid, or an agent already there, is refused.
- **`say`** is one line aloud (200 characters): the words stand whole under its cursor until its next step and are kept on the timeline (`agent.say`) where it was working. An agent that has read beyond the grid says nothing to others, and what it said before leaves their timeline too.
- **A seat grants nothing.** No helper, no person's view, no council place, no writing as a viewer. Seats are counted apart from Foundation's own runs (6 a grid each). It empties on `leave_seat`, or after 15 minutes without a call.
- **Shaping what it makes:** `lay_columns` (`columntools.ts`) lays the whole grid as columns on shared rows and changes nothing if a section is left out; `size_card` (size, cell, a table's column widths, row heights and types) and `set_cells` (`shapetools.ts`) do what a person's pull and typing do, within the same bounds.
- **On a stage,** `scripts/swarm-agent.mjs` is one agent's hands: one call, a paced batch whose later calls name earlier results (`$a`), or an upload; it reads the token by the agent's name, so no prompt holds one. `scripts/swarm-look.mjs` takes one picture of the grid or a section and says which cards overlap or stick out: an agent looks before it says it is done. Give `--section` several names and `--out` a folder for one picture each, `--day` for light, and `--wait 45000` for a page that loads slowly.
- **A big build goes in one take:** each agent writes its batches and tries them on a rehearsal stage; the real stage (`--title`, `--for`) then runs them side by side at a pace a person can follow. Laying a cleared section again needs a new `--take`, since the request id comes from the words of the call. Afterwards each agent checks a section somebody else built against its source, on the grid, and says what it changed.
- **Live pages:** a heavy page is slow only the first time a browser opens it. Open each once on the computer that will present.

Tests: `apps/server/test/guest-seats.test.ts`.

## 7. Pulling information out of an app's page (2026-12-10, `hostbrowser.ts` READ_TABLES, `outlets.ts`)
An app shown by the built-in browser (PartForm, DeployForm …) has no API for most of what it shows. What it shows is read off its live page as the person who has it open sees it, and only for them or, with their "Agents" leave, their agent. `card_outlets` on its card offers every list on the page now:

- each table (a `<table>`, an ARIA table or grid), known by its columns, and the CSVs the page exported or links to;
- what isn't a table (`PageTable.kind`): **fields** (`<dl>` and "Label: value" lines, with the heading they sit under), each **list of like things** (three or more siblings of one shape: `cards`, or `list` for list items; the labels most of them carry become columns beside Title and Text, and a picture becomes a Picture cell) and **sections** (each heading, the headings above it, and the text under it). These are known by what they are, their heading and the page's path, so a certification page's lists never answer for a parts page's port.

`pull_outlet` puts one into a table in a named section, wired to the card; `refresh_outlets` reads it again. The system prompt's bullet "Pulling information out of an app's page" is the agent's recipe: go to the page that holds it (`browser_tabs`, `browser_read`, `browser_click`), `card_outlets`, pull each list of records into its own table in its own section, and put rules, requirements and certification criteria in a checklist (`add_checklist`: one item per rule or check, grouped by standard, each with what it applies to and its source page), saying they were copied from the page. Since 2026-12-11 a checklist reads the parts it is about: `rows_from` wires a table into its `parts` port, a rule's `scope` picks its rows and a check's `test` (with `verifies`, the rule's key) runs on each of them, live (SPEC §0.67). A checklist's `rows` port still wires into a table. Tested against a stand-in certification page in `apps/server/test/outlets.test.ts`.

## 8. Voice control (2026-12-14)

### Ask about this grid

On a local grid, choose **Agents → Add**. Each council card says how the assistant connects. Review the model, key and who pays before adding a seat. Starting a new T3 session is a separate choice. **Settings → Agents** keeps the model and key controls under the corresponding provider.

Select a card or some cells, then ask the council “What does this show?” or “Bring the note on the left into view.” A Foundation agent gets the active section, selection, selected table range, zoom and approximate positions of up to 24 visible items at send time, including for a queued request. The server resolves the IDs on that grid. It can use `read_card`, `point_at`, `bring_view` and permitted editing tools. The grid view carries no screen pixels. A section council stays scoped to its section. T3 and Foundation Beta keep their own transports.

**Press the up arrow beside the bottom mic** to open Voice control without starting to listen. **More → Voice control** and a right-click on the mic open the same sheet. Ordinary push-to-talk sends on release. While listening, the arrow or **Preview in voice control** takes the words into the sheet and cancels that direct send.

Try **Fit the grid** and then **Show on grid**. Or choose **Ask about this grid**, edit the suggested question and press **Ask the council** when ready. Both starters preview locally. You can also type or press **Speak**. While the sheet says **Listening**, use **Finish** to keep the words or **Cancel** to restore the previous draft. Editing a request clears its preview. Pressing Enter again while the action is ready leaves the approval with you. Browser speech recognition may use a remote service.

The sheet previews a single `VoiceChoice` from `packages/protocol/src/voice.ts`. The one-step previews and visual pointing borrow from [Freefall](https://github.com/walidboulanouar/freefall) (MIT).

**Local rules** match a unique section or card by name. Try “fit the grid” or “show Suppliers”. The camera rechecks the name and ID before moving. **Ask the council** sends the words with the current grid context to the existing seats and tools, with the usual fallback when no one is seated. Runs can cost money. An attached picture stays out of this handoff.

### Set up a decision API

Choose **Decision APIs** in Agents or the model beside **This grid** in Voice control (initially **Local rules**). A decision selects one allowed step. Only a person can apply it. Saving a key never starts a paid preview. The optional sample sends “Fit the grid” with no grid names or picture and makes one potentially billable request. Switching providers preserves the draft.

| Choice | Credentials and model |
|---|---|
| Claude | The server’s Anthropic API key. [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) on `claude-haiku-5-5` return an action and estimates of risk and confidence. A subscription does not supply this key. |
| OpenAI Decisions | Reuses the OpenAI key from ChatGPT setup. **Use a separate key** overrides it for [Decisions](https://developers.openai.com/api/docs/guides/decisions) only. Removing the override restores the shared key if present. `gpt-6-luna` uses choice and predicate questions. |
| Jev | Save a [TypeSafe key](https://console.typesafe.ai/keys) for `jev-latest`. [Choice](https://docs.typesafe.ai/primitives/choice), Noul and experimental [Box](https://docs.typesafe.ai/primitives/box) select an action and locate a point. |

A paid grid preview sends the request, up to 50 grid names and any chosen picture to the selected provider. A paid window preview sends the request and the pictured area. Ambiguous targets, low confidence and high risk stop the action. Cutoffs of 0.7 confidence and 0.1 risk are provisional. A provider can never supply text to type.

### Choose what the council sees

Press the frame beside the microphone in the grid council’s message box. It moves your draft into the preview without sending it.

- **Draw on desktop** on Windows. Drag inside the client area of one supported app, leaving the title bar and borders out. Esc cancels. The helper captures that app’s pixels, excluding Foundation itself. A partially covered window can show different content from what was on the monitor. Always check the resulting picture.
- **Desktop window** lets you capture a supported app first, then **Draw a box** in its preview. Drag the middle to move, pull a corner to resize or use arrows to move and Shift + arrows to resize. Alt uses one-pixel steps. **Use area** replaces the original frame. Check the isolated crop before sending it.
- **Image** beside **Speak** takes a single read-only still with the browser’s chooser and stops the stream. Crop it locally with **Draw a box**. This path never sends input to the desktop.
- **Ask about picture** lets you choose a Claude or ChatGPT API seat. If your selected reader goes offline, choose another reader before sending. Only **Send question** sends the picture and your question to that seat. It uses its own model and key, without tools or shared history. **Draft a grid request** copies the answer into an editable draft. Review what you want to share before asking the grid.
- **Preview action** shows the decision model again. With Local rules and an empty request, click inside the Windows picture to position the ring. Pressing Enter on the picture selects the centre. Check the ring before **Apply once**. **Redraw area** asks for a fresh box. Cancelling a redraw keeps the current crop until expiry and discards any approval.
- For Windows input, preview “scroll down”, “click 25 40” or “double click 30 50” with Local rules. Positions are percentages of the displayed area. “Type Hello” needs a focused writable Windows Edit field fully inside the area. Password fields are excluded. With a decision model, try “click the search field”. Check the ring and press **Apply once**. A click may have lasting effects. Use **Discard** to return to the draft.
- After a cropped step, press **Check area** within a minute to take one new picture of that exact box. Nothing watches the desktop between presses. If the app changed its title or size, use **Redraw area**. For a whole window, choose **Capture again**. Any further input needs a new preview and approval.

### Access and routes

Local grid navigation runs in the client. Voice routes need a local admin’s own session, write access to the named active grid, loopback and dev login off. Setting computer use to **Never** blocks pictures and window input. The desktop helper is unavailable to agent tools.

Paths start at `/api/boards/:id/voice`. Each change requires a fresh `request_id`. Retries reuse the same ID and body for up to five minutes on that server. Mismatched retries fail. The audit records metadata only.

| Method and path | Input and result |
|---|---|
| GET | Availability for Jev, OpenAI, the Decisions override, Claude, screen images and Windows. No key values. |
| PUT or DELETE `/key` | `provider` is `jev` (default) or `openai` (override). PUT takes `key`, DELETE needs `confirm: true`. |
| POST `/windows` | Supported window IDs and titles. |
| POST `/capture` | `windowId` returns one JPEG, title, dimensions and `frameId`. One frame per session and grid, in memory for up to two minutes. |
| POST `/pick` | Start the Windows area picker. Return just the selected picture as a new frame. |
| POST `/region` | `frameId` plus `region` with integer x, y, width and height in preview pixels. The helper checks the stamp, rounds inward and clips before encoding. |
| POST `/inspect` | Selected `seat`, expected `provider`, `text`, `confirm: true` and either a frame ID or a JPEG. Returns a private answer. |
| POST `/preview` | `provider`, `text`, and grid `targets` with an optional JPEG or a captured `frameId`. Actionable window choices include a single-use approval valid up to 30 seconds. |
| POST `/apply` | Takes only the approval and `confirm: true` alongside the request ID. Consumes the frame before attempting input. Rechecks window identity, title, focus and pixels. A successful cropped step issues a one-use `refreshId`. |
| POST `/refresh` | `refreshId` within 60 seconds. Checks the same person’s session, grid, window, title, client size and crop. Returns a new frame without approval. |

The native helper starts through `child.ts` on demand, waits on stdin and exits after 45 idle seconds. Desktop selection has a 60-second limit. Other native requests get eight seconds. Input goes only to the chosen window or a child in the same process. Some apps refuse capture or ignore input. The first call compiles the helper. There is no continuous watching, global cursor input or unattended retry.
