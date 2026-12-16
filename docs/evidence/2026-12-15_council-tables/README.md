# Council checklists and timeline pauses

A local Rust server and a second instance shared disposable PostgreSQL data. Chromium sent simulated camera and microphone streams between two clients. The model was the local quantized Qwen 2.5 1.5B companion.

- The transcript samples show the action below the reply, aligned with the speaker in both themes. The timeline samples show Skip pauses. A two-minute gap in the design example advanced to the next line in about four seconds. Disabling the checkbox preserves the original pace.
- In checklist.png the first request created a note and the next created a checkbox table. Both links reached a second client. The saved history retained both object IDs. The draft includes an extra microphone suggestion carried over from the preceding question. Review generated content before relying on it.
- The Rust tests cover concurrent cell edits and requests from the wrong client. The review host test uses synthetic network failures, a restart, and missing acknowledgements. It checks that the Grid receives just one card and ChatForm gets just one post.

Run `node --test scripts/review-host.test.mjs scripts/meeting-voice/council.test.mjs` and the two-server browser test in `apps/chatserver/tests/grid-huddle-browser.mjs` with `HUDDLE_COUNCIL=1`. The screenshots use synthetic data. No company Grid content is included.
