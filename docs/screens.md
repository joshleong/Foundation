# Screens: a grid on the room's display

Josh, 2026-12-25: "stream foundation to the vibe board … put that in the clipboard app that's in the
taskbar as well, push and present to screens, and allow us to select the board we want to stream …
I think we did this in Control … it should be part of foundation, which is to help share what we are
working on."

A **screen** is a display in the room (the Vibe Board's browser, a TV or a Mac mini in kiosk mode,
any computer's browser) that has been paired with this Foundation server. A person picks a grid and
**shows** it there. The screen draws that grid live, as Foundation itself does: the real cards at
the display's own resolution, every edit landing as it is made. It is not a video of someone's
window. Nobody has to keep their own window on the grid.

## What it takes from Control

Control's Surfaces (`Control/docs/SURFACES.md`) puts approved pages on workshop displays through the
HomeForm hub. From it:

- **One list of displays**, each with a kind (Vibe Board, TV, projector, browser), whatever route
  reaches it.
- **A receiver page on the display.** It is opened once in the display's own browser, paired, then
  left open. It asks every few seconds what it should show.
- **A press shows, a press stops.** "Online" means the page checked in recently, not that the
  picture rendered.
- **Forgetting ends it.** A forgotten display's cookie is nobody, and it shows a new code.

What differs:

- Foundation's own server is the hub, so there is no Home Assistant.
- The display shows a **grid**, through Foundation's own sync, not an arbitrary web page in a frame.
- Pairing is a **code shown on the display** and typed by a person at their computer (as a TV app
  pairs), so nobody types a key on a wall-sized touch screen.

## The rules it keeps

1. **A screen is not a person, and not a session of one.** It is its own principal (`screen:<id>`).
   Its cookie, `foundation_screen`, is HttpOnly, never in a URL, and stored only as a hash. It is
   never counted as a person (`requirePerson` refuses it), so it starts nothing.
2. **A screen reads exactly the grid it shows, and nothing else.** `canSeeBoard` answers yes for a
   screen only for that grid. Its account role is viewer, so the sync socket is read-only and every
   write route refuses it. Requests outside a short list of reads are refused (`screenGate`): of its
   grid, only what the cards draw (never its history, timeline or councils), and of any other, nothing.
   Showing a game's art grid, it also reads that one art book's items and files ([art-books.md](art-books.md)).
   The gate goes by who the request is, never by which headers it carries. When
   what it shows changes or stops, its open sockets are closed.
3. **Only a person pairs, shows and stops.** Each is the person's own session's press
   (`requirePerson`), never an agent's. A viewer can do none of them. Showing needs the person to
   see the grid themselves.
4. **A pairing code is random, hashed, single-use and short-lived.** Six characters from an
   alphabet without look-alikes, valid for 10 minutes. It is asked for only from this computer or a
   private-network peer (as an invitation is), never through a proxy, and wrong codes are limited:
   10 a person and 50 in all in 15 minutes. The code is told once, to the display that said hello.
5. **A screen follows only the person who pressed.** `follow` names one open window (its presence on
   the grid), and the server takes it only if that person's own sync socket holds it there. It moves
   the screen's view of a grid it already shows, and nothing else. Close the window and nobody is
   followed.
6. **Forgetting a screen needs `confirm`.** Its token goes with it, and the display returns to
   showing a code.

## The shape

```text
Screen   { id, name, kind: vibe_board|tv|projector|browser, pairedBy, pairedAt,
           showing: { board, boardName, section?, follow?, by, at } | null,
           lastSeen }                                  online = seen in the last 15 s
Pending  { code (shown), codeHash, expiresAt }          before a person pairs it
```

Server: `apps/server/src/screens.ts` (table `screens`); routes:

| Route | Who | What |
|---|---|---|
| `POST /api/screens/hello` | the display, unsigned, this computer or a private-network peer | Makes a pending screen and its cookie, or answers with the one it is; a fresh code when the old one has run out |
| `GET /api/screens/me` | the display (its cookie) | `pending` (never the code again), or `paired` with its name and what it shows; marks it seen |
| `POST /api/screens/pair` | a person, not a viewer | `{ code, name, kind }` pairs the display showing that code |
| `GET /api/screens` | a person, not a viewer | the team's screens, whether each is online, and what each shows |
| `POST /api/screens/:id/show` | a person who can see the grid, not a viewer | `{ board, section?, follow? }`; the same grid framed another way keeps the screen's socket |
| `POST /api/screens/:id/stop` | a person, not a viewer | it shows nothing |
| `POST /api/screens/:id/rename` | a person, not a viewer | `{ name }` |
| `DELETE /api/screens/:id` | a person, not a viewer, with `{ confirm: true }` | forgets it |

## Where a person sees it

- **On the display:** open `http://<the server's network name>:4410/#/screen` once (the server's
  On your network must be on). It shows a code in large type and where to type it. Once paired, it
  rests on the screen's name until a grid is shown, then draws the grid with no chrome: the
  presenting floor, without the HUD or the sections' tools (`body.is-room-screen`; the list of what
  it never shows is `timeline/watch.css`'s, shared with watching a build). People's pointers stay,
  so the room sees who is at work. The grid's name sits in a glass pill in the corner. It frames
  the whole grid (or the shown section) and frames it again every 20 s while nobody has touched it
  for a minute. Touch can pan and zoom it. When it is given another grid, or the server has been
  updated, the page loads again by itself.
- **In the Clipboard** (the top bar's tool and the tray's window): a **Screens** pane. Each screen
  shows its name, kind and state (Showing *grid*, Ready, Offline). Pick a grid, and one of its sections if
  only that is wanted, and press **Show**;
  **Stop** clears it. **Follow me** puts up the grid open in this window and keeps the screen on what
  this window shows, as you move, zoom and **Present** (P). **Pair a screen** takes the code, a name and the kind.

## Follow me

The followed window publishes one rectangle, the part of the grid in its open paper, in its presence
(`view`, ten times a second at most, and only while a screen follows it). The screen fits that
rectangle to its own shape, so a laptop and a wall show the same part, the wall with more around it.
Present moves the same view, so presenting steps the wall too. A pill over the grid says which screen
follows you, with Stop. A touch on the screen holds its view for 8 seconds, then the presenter has it
back. Code: `apps/client/src/screens/lead.ts`, `view.ts`, `ScreenLead.tsx`.

A picture or a pile opened full size goes up on the screen too, steps with the presenter, and closes when
they close it (`picture` in the same presence). If their connection drops for a moment the screen stays on
what it showed, and follows again when they are back.

It isn't in the tray's window, which has no grid open to follow. Opening another grid ends it, on purpose:
a grid goes up on a wall only when a person presses for that grid.

## A window to stream

For a display that can't open Foundation (a TV cast to from an app, a call's shared window), a grid can
be opened in **a window of its own** and that window shared in whatever does the casting. It sends
video, so it is second best: where the display has a browser, pair it.

| The way | Use it when | What the room sees |
|---|---|---|
| **Present** (P) | You are talking it through, on this computer's own screen | This window, section by section |
| **On a screen in the room…** | The display can open Foundation | The grid itself, live, at the display's own resolution |
| **In a window to stream…** | It can't, or it is a call | A video of a clean window of that grid |

The last two are one group, **Show it on a display**, in a grid's right-click menu in the side menu, and both are listed
under **Screens** in the Clipboard: a window that is open is a row with its state, **View**, **Mark
streaming** and close. Beside the grid's name, in the side menu and on its tab, a pill says **Ready**
or **Streaming**, only while its window is open.

The window (`/?output=1&board=<id>`, `apps/client/src/presentation/`) draws the grid on its own tracks
with the read-only cards a replay uses. **View** fills the width (W), fits the whole grid (F), or plays
its pictures and muted clips one at a time (M, the arrows to skip). It keeps these rules:

1. **It writes nothing.** It reads through one empty state vector and never announces an epoch, so the
   server grants it a read-only socket even for an editor.
2. **It shows its one grid.** Changing the hash changes nothing, and there is no sign-in form and no last
   open grid to fall back to.
3. **It goes blank** when the person signs out, another account signs in, or access is lost. When the
   connection drops, it goes blank and comes back with a new document and new file links.
4. **It fetches only this server's own files,** from this grid. Anything on another host is its name.
5. **In the desktop app it can't be navigated elsewhere** (`src-tauri/src/board_output.rs`): each window may
   load only its own grid's address, and closing it ends it (it never stays in the tray).
6. **A person says it is streaming.** No browser tells a page that another program is capturing it, so
   Foundation says Ready until someone presses Mark streaming, and that mark ends with the window.

The windows are known to the other windows of the same browser, account and server only. CAD, maps, live
apps and outside players show as a name or a mark, content longer than its card is cut, and notes left
on cards are not drawn. Foundation Beta doesn't have it.

## Not done here

- **What else opens over the grid** (a card's editor, a sheet, the neuron view) stays on the presenter's
  own window.
- **Casting** to a TV with no browser (Chromecast, AirPlay), and the Vibe Board's own screen
  mirroring. Foundation starts neither: a person shares a window to stream in them, and it is video, not
  the grid.
- **HTTPS on the network:** On your network is plain http (SPEC §7).
