# A spoken question about one live Grid entry

## The problem

In a local call, a participant changed B1 of a newly drafted checklist to “Inspect the violet camera mount before the call.” The correct cell reached the inviting desktop. Asked for the first task, the model paraphrased it and guessed that “violet” could refer to a lens or filter. The cell said neither.

## What changed

An invited Council member reads a single requested checklist item or row from the inviting desktop’s synced table. It names the source and position and includes the checkbox state. Only a complete, readable entry is quoted. Requests for advice and new cards still use the local model. A quote records the state at the time of the answer. It doesn’t certify the contents or track further edits.

## Reproduce

Use two local Rust ChatForm instances sharing a disposable development database, a Vite client on port 26741, local Qwen and the local Kokoro and Whisper companion. Run `apps/chatserver/tests/grid-huddle-browser.mjs` with `HUDDLE_COUNCIL=1`, `HUDDLE_KOKORO=1`, `HUDDLE_TODAY=1` and `HUDDLE_WHISPER=1`. All names, work, speech and camera streams here are test fixtures.

1. One client asks Rowan to draft a note and a checklist. The other edits B1. An open question sends the new task in the local model request. The answer to this kind of question can still be generic.
2. Local Kokoro supplies the guest’s question through a synthetic microphone. The meeting’s audio worklet captures it, and local Whisper transcribes “Rowan, what is the first task on the current checklist?” Both clients show [the same answer](live.png). This ask sends no inference request. The test checks the exact task and checkbox state, the local voice request and the absence of a new card.
3. A third browser [plays the host’s save](timeline.png) from Today. The local voice request contains the same words and audio playback advances. The save keeps both existing card links and excludes the guest’s question. The same entry plays after the live call restarts. A new save takes its place on Today.

## Other checks

The focused client tests cover edited cells, ordinary and legacy tables, ambiguous names, role and section boundaries, hidden entries, complete measurements and creative requests. A local timing sample of 100 row lookups among 1,000 synthetic cards and 15,360 nonempty cells took 0.08 ms at the median and 0.27 ms at the 95th percentile, with zero document updates. That measurement covers only the local selection and formatting. It excludes transcription, network and voice time.
