# Undo in notes, and a note page opened from a grid (2026-12-21)

Found by using a grid for ordinary work in Chromium and WebKit, a key and a press at a time.

## Undo

| What was done | Before | Now |
|---|---|---|
| ⌘Z while writing in one note, after writing in another | In WebKit one ⌘Z emptied both notes. The caret moved to the other note. | The step comes back in the note being written in. The other keeps its words. |
| ⌘Z with nothing left to undo there | It went on to another note. | Nothing happens. |
| ⌘Z on the grid after writing in a note | One letter at a time | A phrase at a time, then the note itself |
| Undo and redo by turns, in the note and from the grid | The same words came back two and three times. | Each word is there once. |
| ⌘Z after a teammate wrote in the same note | Not tried | Theirs stay. |

A browser keeps one undo history for a whole page, and the notes' formatted words were left to it. It knew nothing of the
note's own history or the grid's. ⌘Z in a note now uses the note's own history (`noteUndoManager` in `sync/board.ts`,
`PageSync.history` for a card that shows a note page), and the browser's undo never runs on a note's words. After a step
the caret is at the end of what changed (`lib/caret.ts`). On the grid, letters typed on in the same text are one step
(`carriesOn` in `lib/keysHeld.ts`). A pause of 0.8 s, Enter, Tab, Escape or a shortcut starts the next.

## A note page opened from a grid

A note page's board holds one note and no sections, and the app took a board with no sections for a new, empty grid. So
opening a page from a grid wrote that grid's sections and cards into the page. A board that holds a page's words is now
only read. `note-pages.spec.ts` asks the server what the page holds after it was opened: with the earlier `board.ts` it
answers with the grid's section and cards, and now with the one note.

## Checked

- `e2e/note-undo.spec.ts` (new): five cases, each in Chromium and WebKit, 10 of 10.
- `note-pages` 4, `new-grid` 3, `grid-undo` 5, `together` 11, `note-format` 4, `format-bar` 3, `text` 2,
  `objects-clipboard` 2, `table-sheet` 8: all pass.
- `test/note-undo.test.ts` (new) and the client suite: 916 pass, 0 fail. Typecheck and the security check are clean.
- `note-keys.spec.ts` stops at its first step in both engines, as it did before this work: the toolbar sits 9 px over
  the note's foot. Its other steps did not run.
- Not run in the installed Mac app.
