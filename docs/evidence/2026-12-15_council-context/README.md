# Ask about a checklist edited during the call

The picker explains the local Council’s access in [day](design-light.png) and [night](design-dark.png). The specimen fit widths of 240, 296 and 360 CSS pixels at `#/design/chat`.

## Two clients and a local Council

Run `apps/chatserver/tests/grid-huddle-browser.mjs` with the disposable PostgreSQL setup, two local Rust processes, Vite on 26741, and `HUDDLE_COUNCIL=1 HUDDLE_KOKORO=1 HUDDLE_TODAY=1`. The local voice and model companions were already available. All meeting data and camera inputs in this test were synthetic.

1. Rowan created a note and a checklist from the inviting participant’s prompts. The other participant changed the first task in their own workbook to include a violet camera mount. The test waited for that edit to sync to the host.
2. The second participant asked Rowan for the first task. Only the section excerpt supplied the word “violet”. The model identified the edited mount, and the same reply appeared on both clients. No extra card was made. The host saved the answer and its two earlier card links. The guest’s question stayed out of the host’s save.
3. A third browser played the [saved reply](reply.png) with local Kokoro, checked audio progress and opened the note and table. Replay worked after a new call started on the same card.

Before the change, the inviting client only passed the table name. Sending the entire draft history with an updated checklist still produced a stale answer. A longer second task could also displace the first in a model response. The client now resolves a single requested row or task in the synced cells and leaves competing drafts out of direct lookups. The tested answer correctly identified the edited mount and added speculation about its color. Answers can paraphrase the source. Check the actual cell for exact wording.

## Limits and checks

The client tests in `apps/client/test/council-context.test.ts` cover current and legacy sheets, missing and stale seats, hidden and wired data, other sections, earlier discussion, long rows and the character budget. In a local Node timing check on a synthetic document with 1,000 cards and 15,360 populated cells, 100 selections took 2.7 ms at the median and 3.5 ms or less at the 95th percentile with no document updates. This measures excerpt selection alone. It excludes inference, audio and transport.
