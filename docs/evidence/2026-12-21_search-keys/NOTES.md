# Search answers the keyboard

Found by using the board, 2026-12-21. In the Search panel the arrows and Enter did nothing from the field, and a result
reached with Tab did not answer Enter. ⌘K and Find in grids already worked that way.

- The first result is marked as the one Enter opens; the arrows move the mark, round both ends, and the caret stays in
  the field (`arrows-chromium.png`, `arrows-webkit.png`: the second of two, after one press of Down).
- Enter pressed before the results are in opens the first as they come, never one of the words typed before.
- Opened by a key, the panel over the bar closes; pinned at the right it stays. A mouse press works as it did.
- Esc on a result closes Search.

`apps/client/e2e/search-keys.spec.ts` does all of it in Chromium and WebKit.
