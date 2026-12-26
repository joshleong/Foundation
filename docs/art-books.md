# A game's art book on a grid

Josh, 2026-12-25: "pull in all the work that is being done in frontier and wild child … make that a first class member
of foundation, but pull from their art servers … give us the pill context menu to approve, disapprove and add notes …
and that propagating back … an action to re-draw … pull in their 3d objects and videos as well."

Each game keeps its own art book: its pictures, films and 3D objects, what was said of each, and its queue of things to
draw again. Foundation follows it and keeps no second copy. A card holds only which item it is.

## The contract (version 1)

What an art book answers on its own computer, on loopback, under `/api/art/v1`. Both games answer the same.

| Request | Answer |
|---|---|
| `GET` (the root) | `{contract: 1, book, name, redraw}`. `book` is `frontier` or `wildchild`; `redraw` says in a sentence what asking for one does there |
| `GET /items` | `{items}`: every item in its newest version, in the book's order |
| `GET /items/<id>` | `{item}`, with the words it was drawn from (`words`) |
| `GET /items/<id>/file?v=&size=small\|large\|full` | The file, whole or in part (`Range`). `small` and `large` of a film or an object are a still, where `small` is true |
| `GET /events` | Server-sent: `event: changed` whenever anything is different |
| `POST /items/<id>/answer` | `{request_id, v, by, verdict?, note?}` gives `{item}`. An older `v` is refused (409); the same `request_id` again changes nothing |

An item: `id, kind (picture | film | model), title, say, group, made, v, no, type, size, small, verdict, note, by, at`.
A verdict is `approved`, `disapproved`, `redraw` or empty (none). A note is added under the name in `by`, never in place
of what was there.

**Asking for a redraw paints nothing.** It puts the item in the game's own queue with its note. Whoever runs that queue
starts the painting there, and what it costs is decided there.

## In Foundation

| Part | Where |
|---|---|
| Names, the item, `source` | `packages/protocol/src/art.ts` |
| Following a book, its grid, its files, answers | `apps/server/src/artbooks.ts` |
| One live copy a window; the collected cards | `apps/client/src/art/artLive.ts` |
| The card, its pill, the group bar | `apps/client/src/panels/ArtCardView.tsx` |
| Connecting | `apps/client/src/settings/ArtBooks.tsx`, in Settings → Places |

- **Connecting** is an admin's, at the server's own computer. The address is a port on that computer; the server checks
  that the book there is the one it says. It makes the grid (**Frontier** or **Wild Child**), open to that admin alone
  until "Everyone who signs in here can open its grid" is ticked. ⌘K has "Open Frontier's art".
- **The grid** has a section a kind, newest first. The first time it brings the newest 60 pictures, 24 films and 24
  objects that nobody turned down; the book's own card brings in older ones. After that every new item gets a card at
  the top (no more at once than that first few), and a new version moves its card there. A card a person removed stays
  removed, and one they moved elsewhere stays where they put it.
- **An answer** is signed with the session's name, never one the request claims. A person who can write the grid may
  give one; a viewer can't; an agent may add a note and gives no verdict. **Collect** (or Shift-press) gathers cards, and
  one bar answers them all.
- **A spoken note** uses the browser's own speech recognition, as the Plan grid does (`lib/voice.ts`): the microphone
  opens on the press, and the words wait in the line to be read. In Chrome the sound goes to Google to be recognised.
  Only the words reach the game.
- **Who sees an item** is who can open its book's grid, wherever a card of it lies.
- **On a screen in the room** ([docs/screens.md](screens.md)), the Vibe Board among them: the Clipboard's **Screens** pane
  shows the grid there, live. A screen is not a person, so it can't answer: that is done from a computer, and the screen
  shows it. It reads the book's items and files only while it shows that book's own grid.
- A book that closes is said on its cards, and followed again when it is back.
- Frontier's 3D files carry paint marks where colours would be, so its objects are shown as plain shapes; the book's own
  still, where there is one, has the colours.
- Not in the Beta line.

Tested in `apps/server/test/artbooks.test.ts` and `apps/client/e2e/art-books.spec.ts`, both against a made-up book.
