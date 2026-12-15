# Linked invitations and recorded reviews

The fixtures use test accounts. No guest deliveries, private board contents or personal recordings are included.

From a Grid, open the command bar and choose **Set up a meeting**. Enter a topic or use **Import an invitation or checklist** to preview a meeting brief. The preview states the destination before a write. A brief can include a selected list of checks and its source.

```json
{
  "title": "Parts review",
  "section": "Design",
  "source": "Studio / Assembly",
  "checks": ["Which samples need a new drawing?"]
}
```

The Google Calendar case imports an organizer-supplied event snapshot. The linked meeting displays its replies to the organizer. Opening the shared section uses the same team destination as the event. The [browser test](../../../apps/client/e2e/meeting-review.spec.ts) exercises this using a synthetic event and asserts there is no send.

Use **Meeting actions → Agent review** on a Grid meeting. Preview the named turns, then start a recording. Only local Kokoro voices run. The archive retains the voices and words, plus the opening Grid snapshot. A stop or disconnect cannot turn on a camera or microphone. This mode reads prepared contributions and requires no cloud model.

The production browser test observed a progressing audio element for each speaker during replay with no calls to getUserMedia. Server tests cover admission, idempotency, replies, competing sends, clip retention, stop, and exclusion of unrelated activity.
