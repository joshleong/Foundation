# Saved Huddles on the Grid timeline

[Day](review-day.png) shows Piper speaking during replay. [Night](review-night.png) shows the same saved Huddle reopened after reload. The [day](design-day.png) and [night](design-night.png) design specimens at 2× show the text-only path.

A local Chromium client started a test Huddle on a Rust server with disposable Postgres and invited two helpers. With the empty timeline already open, the client pressed **Save to timeline**. The command subsequently moved to the meeting actions menu. The saved Huddle appeared immediately. The client left, opened the saved Huddle and played both lines with the local Kokoro companion. Both WAV clips played in native Audio elements, in order. The active transcript line followed the second speaker. After reloading, both the Grid timeline and the section’s **Replay notes** button opened the two lines again.

The server returns the latest 30 saved reviews for the Grid. A review has the saving device’s own lines and agent replies. A timestamp marks when a line appeared. Voice generation can take longer than the gap between lines. The playhead waits for the current reply before starting the next. Camera, microphone and historical Grid frames are absent. The live Grid stays visible. No production meeting or personal media was used.

The client cases in `apps/client/test/saved-huddles.test.ts` cover section scope, time ranges, spoken lines ending at the final timestamp, cancellation, seeking, replay and longer answers.
