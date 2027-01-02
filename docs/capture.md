# The capture clipboard

Josh, 2026-12-17: "a better version of the screen snapshot tool I use every time to reticle select a
portion of the screen, save the screenshot to my desktop, and then upload it to something like
chatgpt or claude … a temporary clipboard that shows up as a top right tool in Foundation, that
captures everything, allows me to voice over notes on it, mark it up if I want to … and stores that
in a visual clipboard that makes it easy to drag it into foundation, drag it into another app."

Josh, 2026-12-23: "make it more like the foundation today page, but more glass morphism more icons,
the record features should be pinned to the top … span the height of the right side … record the
screen as well as myself talking and taking notes as well … features that you would see in a loom
like product … granola like features where you can turn it on for transcriptions of meetings and
notes and store them in a subtab … allow the notes to sync to a grid with notes in foundation."

Josh, 2026-12-28: "a little translucent as well on windows … make sure it maintains contrast … resize-able
… the received and vault are off screen … collapse the icons to fit the current width … more delight in the
check marks the toggles the pressing of buttons the dragging and dropping … I should be able to drag that
image into this chat and vice versa on macs … capture should be smaller icons at the top until it is
expanded, as well as the send as feature".

A capture is picked from the screen, lands on a clipboard, can be marked up, written on and talked
over, and is pulled from there onto a grid or into another app. It is also written into the
Screenshots folder. The same place records the screen with your voice, camera and notes, and takes
notes in a meeting. One bar stands at its top: four marks (**Capture**, **Record**, **Area**, **Meeting**), what
they use behind *Recording options*, and at its right end **Screens** and **Send**. Each of the last three
unfolds under the bar, one at a time; the options stay as they were left. Under it are the tabs:
**Captures**, **Recordings**, **Meetings**, and **Received** and **Vault** where the shell has them.

## Where it is

| Surface | What it is |
|---|---|
| The top bar's **Clipboard** tool | The board in the right-hand pane of Foundation's window (`shell/Tools.tsx`). Foundation line only; Beta's bar is as it was. |
| The **tray icon** | Foundation in the taskbar's corner. A press opens the tray's window; its menu has New capture, Record the screen or a meeting, Clipboard, Open Foundation, Screenshots folder, the Win+Shift+S switch and Quit. A double press opens Foundation. |
| The **tray's window** (`clipboard.html`) | The same board, 440 wide and as tall as the screen's work area, down its right side, until a person makes it their own ("The window", below). Opens from the tray and after a capture. It grows while the browser's picker is up or an area is pulled, and goes back ("The window", below). |
| The **stage** (`capture.html`) | The screen under the pointer, held still, with a bar to choose Region, Window or Screen. Pictures only. While a recording runs the same window is a **strip** at the top of the screen: the time, a note, Pause, Stop, throw away. It is kept out of what is recorded, can be moved, and can be put away. |

Closing Foundation's window leaves it in the tray; Quit is in the tray's menu and is the cross on the tray's window.
A second launch shows the window again, as before.

## The window

`src-tauri/src/clipboard.rs` says where it stands and what it is made of, the same on a Mac and on Windows.

- **It has two ways out** (2026-12-31, Josh: "a dismissal arrow, the close button should actually exit out of it").
  The arrow, or Esc, puts the window away and Foundation stays in the tray. The cross quits Foundation, as the
  tray's Quit does (`clipboard_quit`, granted to this window only). Where Foundation's or ChatForm's window is open,
  or a server this app started is running, it asks first, and a second press is the answer. While a recording runs
  it says so and ends nothing.
- **Put away, it goes to the right** (Windows; 2027-01-01, Josh: "when dismissing as well according to the icon it
  should animate to the right"). By the arrow, Esc, the tray's icon or Alt+F4 it slides off the screen's right edge in
  200 ms, and it comes back in from there in 280. Turned round on the way, it goes back from where it is. Standing
  further in, or where another screen begins at that edge and would show it passing, it goes 72 px to the right and
  fades. With Windows' animations switched off it goes at once, and so it does for a capture. On a Mac it goes at once.
- **Hidden, it is cloaked** (Windows; `clipboard::on_screen`; 2027-01-01, Josh: "creates an empty white rounded
  rectangle on the screen, and can't be removed"). Windows drew this window while it was hidden, from the moment
  Foundation started until it was first opened: an empty white sheet with no window there to press. Without its
  shadow it doesn't, but the shadow is wanted, so `DWMWA_CLOAK` keeps it off the screen too. It is shown and hidden
  only through `on_screen`. Foundation's own window, made hidden after an update from the tray, isn't drawn.
- **It is never left empty** (Windows; `src-tauri/src/revive.rs`). What closes this window is drawn by its page, so
  without its page nothing does. When WebView2 says a page's process or the browser under every window has ended, the
  clipboard, the strip, the stage and Control's words are put away at once, and each window is made again, Foundation's
  and ChatForm's too. While the clipboard, the strip or the stage is on the screen its page is asked each second whether anything is
  drawn in it; three times nothing, and it is put away. The clipboard is then made again and comes back if it was open.
  A page that doesn't answer is left alone, and a clipboard isn't made again while a recording runs: either may be
  holding one. A strip made again while a recording runs waits to hear of it before it says there is
  none. After three times in ten minutes a window stays away until the tray's icon is pressed. Which window and why is
  written in `windows.log`, in the app's data, and nowhere else.
- **The bar unfolds in one movement** (`Deck.tsx`). The drawer under it takes its height; the bar keeps its own, and
  no button on it moves. The mark that unfolds it is two points facing away, which turn to face when it is open.
- **Its size is a person's.** Pulled wider it stays docked down the right side at that width; made shorter
  or carried off, it comes back where it was left (`clipboard.json` in the app's data). A place on a screen
  that is gone is docked again. A double press on its bar docks it. It is never under 320 × 420.
- **It grows for the picker and for an area** (2026-12-30, Josh: "when it selects the screen the pop up should be a
  little larger it gets scrunched up in the bar … animate the bar to grow a little larger"). WebView2 draws "Choose
  what to share" inside the window that asks, and 440 is too narrow for it. `clipboard_room` widens the window to
  860 × 760 or more before the picker is asked for, from the edge it stands at, in about a fifth of a second (at once
  where less motion is asked for). An area gets the whole of the screen the window is on. Then it goes back to where
  it stood: the larger size is never kept. On a Mac the picker is the system's own, so only an area makes it grow.
- **It is out of the picture while it does** (Windows): the clipboard is left out of what is shared while the picker
  and the area are up, so what is under it can be pulled, and for as long as an area is recorded, so what was pulled is
  what is kept. A recording of a whole screen shows it, as before.
- **Its ground is the system's dark glass**: macOS's under-window material, held dark by day too; Windows
  11's acrylic (22H2 on, and solid while the window isn't the one in use, as Windows draws it). The shell
  says so (`ShellInfo.glass`) and only then does the page let the desktop through, under the room's shade. Dark is
  asked for again each time it opens: at any change of Windows' settings the window toolkit gives every window the
  system's own light or dark, and on a light Windows the glass turned light under white words.
  Everywhere else, an older Windows included, it keeps its solid ground.
- **The words keep their contrast.** `e2e/clipboard-window.spec.ts` measures every word against the pixels
  behind it, over the lightest any of macOS's dark materials drew (145 of 255; the one in use drew 87 over
  the same backdrop), day and night: 4.5 to 1 or more.
- **Every tab is in reach at every width** (`Bits.tsx`, `useTabs`): where the names don't all fit, the
  picked tab keeps its name and the rest fold to their marks and counts, with their names on a roll-over.

## The clip

One shape, in `apps/client/src/capture/clip.ts`: a `Clip` has an id, a kind (image, video, or audio for a meeting), when
it was taken, its size, its file name in Screenshots, where it came from (`ClipSource`: how it was
picked, the window's title and program, the pick's rectangle on its screen, the screen's scale), a
note, its marks, and a voice note's or a video's length. A `Mark` is a tool (pen, arrow, box, text),
one of six fixed inks, and points in the capture's own pixels.

The clipboard is kept by the page, in the origin's IndexedDB (`store.ts`), newest first, at most 40
pictures. A recording or a meeting never falls off the end: it stays until a person removes it, which asks twice. Foundation's window, the tray's window and the stage are the same origin, so they share it,
and a `BroadcastChannel` tells the others when one changes it. It is this device's and this
person's: nothing is sent anywhere until a person drags a clip out. A stored clip is read back as
untrusted (`parseClip`).

A recording or a meeting also has a title, its `moments` (a note with its time, marked Note, Action,
Decision or Question), its `lines` (what was said, when, and by whom: *Me* from the microphone,
*Others* from the computer's sound), how many phrases were `missed`, and the note it is kept in on a
grid.

Each clip keeps its capture as taken (`original`) and the picture with its marks drawn in
(`image`). Both the marks on the editor's screen and the saved picture are drawn by one painter
(`marks.ts`), so what is saved is what was drawn. Marks stay marks: Undo takes the last one back.

## What a drag carries

- the picture with its marks drawn in (or the video);
- the voice note, if one was recorded;
- a notes file (`notesMarkdown`): the person's note first, then any words written on the picture,
  then what the capture is (file, time, size, how it was picked, the window and program). A picture
  with nothing written or said on it goes alone (`hasWords`): a chat is given the picture, not a file about it.

Onto a grid they arrive as dropped files and become cards through the same intake as any dropped
file (`lib/ingest.ts`): an upload that is archived, never deleted. In Foundation's desktop app the
drag is the system's own (`clip_drag`, on macOS as on Windows), so it goes into any program that takes
files. Dropped where it was taken, the clip shows a tick. In a browser the page's drag carries the files to
the grid in the same tab.

## What can be dropped on it

A picture dropped on the board from another app, a folder or a web page is kept as a clip, and so is one
pasted while the board has the keyboard (`dropIn.ts`). While one is held over it, the whole board says
where to let go. A page's picture that comes as an address is read once, over https only, with no cookies
and no referrer; a site that refuses is said, with the way round it (copy, then paste). A clip let go on
the board it came from is not kept twice. Anything but a picture is refused in words: files for another
device go on that device, in Send. Held over Send's mark, a drag unfolds it.

## Files

| What | Where |
|---|---|
| The capture | The person's Screenshots folder (`FOLDERID_Screenshots`, or Pictures/Screenshots), as `Foundation 2026-12-17 143022.png` or `.webm`. Rewritten when its marks change. |
| Voice note, notes, small picture | `clips/<id>/` in the app's local data folder, so the drag has files to carry. Removed when the clip leaves the clipboard. |

Taking a clip off the clipboard, or letting it fall off the end, never removes its file from
Screenshots.

## The desktop shell's part (`apps/client/src-tauri/src/capture.rs`)

- **The grab.** GDI copies the screen under the pointer and lists the windows on it (title,
  program, frame bounds from DWM, front first). The page reads it as a BMP, crops it and makes the
  PNG. One screen at a time: the one the pointer is on.
- **The stage and the tray's window** are made hidden at launch, so a press meets a loaded page. The
  stage is shown only once it has painted the grab. `capture_strip` makes it the strip, and a capture
  taken during a recording gives it back afterwards.
- **Long recordings** are written in slices of 16 MB (`clip_save`), as `….part` until whole.
- **Win+Shift+S.** Windows keeps that shortcut for its Snipping Tool and refuses `RegisterHotKey`
  for it, so Foundation takes it with a low-level keyboard hook. The hook is taken into use only
  after a person switches it on (the board's offer, or the tray's menu); the choice is kept in
  `capture.json` in the app's local data. With the switch off the hook passes every key on.
- **Commands** answer only Foundation's own three windows (`capabilities/capture.json`). A name or
  an id from the page becomes a path only if it matches a narrow pattern (`safe_name`, `safe_id`):
  the page can write only capture files into Screenshots and the app's `clips` folder, and can drag
  out only those.
- **Updates from the tray** (`tucked.rs`). With the window open, a person presses Update, as
  before. With it closed nobody is there to press, so while the window is hidden Foundation asks
  the same signed feed every 30 minutes, takes a new version and starts again in the tray (Josh,
  2026-12-17: "I'd like for this to restart if a new update to foundation is pushed"). Never while
  the window shows, a capture is in hand, or a recording or a meeting is running, its strip put away
  or not.

A page with no such shell (a browser tab, Foundation Beta) asks the browser's own "choose what to
share" for one frame and lays the same stage over the page; it has no folder to write to and no
tray.

## Recording the screen

**What went wrong** (2026-12-23, Josh: "opening a web page that I didn't know where it was going on
the bottom and un-dismissable"). Video opened the stage, and a pick there folded the stage's window
to a 340 × 64 pill at the foot of the screen *before* it asked to share. WebView2 draws its "Choose
what to share with http://localhost…" inside the window that asks, so the picker hung off the pill:
its Share and Cancel were below the foot of the screen. Reproduced in the desktop shell; the sizes
are in [the evidence](evidence/2026-12-23_clipboard-recordings/before-shell.txt).

**The order now**: press Record in a window of ordinary size, answer the system's picker, pull an
area if it was **Area** that was pressed, 3-2-1, record. The one thing that moves before the picker is answered is the
tray's window, which grows to hold it. **Area** was a switch under the options until 2026-12-30; now it is a start of
its own on the bar, and **Record area** in the grid's media tray begins the same recording with what was last chosen.

| While | The ways out |
|---|---|
| choosing what to share | the picker's own Cancel; Cancel on the clipboard. Closing the picker is an answer, not an error. |
| pulling an area | Cancel on its bar, or Esc; *All of it* skips the pulling |
| counting down | Cancel, or Start now |
| recording, paused | Stop and keep, Start again, throw away (asks twice); the browser's own *Stop sharing* keeps it |
| the clipboard is closed | the same, on a pill at the window's top right; over the desktop, on the strip |

Switches under the starts say what a recording takes, and are remembered on the device: your
microphone, the computer's sound, your camera, words, the countdown. A switch opens nothing
except the camera's own preview; the microphone and the screen open only on Record or Meeting
(`session.ts`, one recording at a time across every window). The camera sits in a corner or side by
side, as before. The screen is taken at up to 2560 px on its long side and 30 frames a second.

WebView2 adds a bar of its own at the foot of the screen, "http://localhost:31440 is sharing…", with
*Stop sharing* and *Hide*. It is the browser's notice that a page can see the screen, so Foundation
leaves it there and says beside Stop what it is. That bar and the picker's title name a page by its
address, and WebView2 gives an app no way to put a name there instead: only another address for the
page would change the words. The page's address is also what its sign-in, settings and clips are kept
under on this computer, so changing it needs those carried over. Until then the clipboard says, while
the picker is open and while it records, that the address is Foundation on this computer.

Opened, a recording plays at 1× to 2×, its moments stand as ticks under it, a note's or a line's time
plays from there, *Keep this frame* makes a picture of it, and it can be named and downloaded.

**Left out on purpose**, though a Loom has them: trimming; share links, view counts and other
people's reactions (a recording stays on this device until it is pulled onto a grid); drawing on the
screen while it records; backgrounds behind the camera; titles and summaries by a model (that is a
paid call, and nothing here makes one).

## Meetings

**Meeting** takes no picture: it listens to your microphone and, if Sound is on, to what the computer
plays (the system asks which screen or tab to take the sound from; its picture is dropped at once).
You write notes as it goes. What is said is written beside them. It is on the clipboard from its first
second and saved every ten, so a crash costs the sound and not the notes. *Keep a meeting's sound* off
keeps only the notes and the words. Tell people they are being recorded: Foundation does not.

**Who writes the words down** (`speech.ts`), best first: Whisper on this computer (the companion),
Whisper on Foundation's own server (`POST /api/speech`: a person's own session, one phrase at a time,
nothing kept). Neither costs anything and no other company hears it. With neither, the clipboard says
so, and a person may switch on the browser's own recogniser, which sends the microphone to the
browser's maker and cannot hear the others; it is never chosen for them, and WebView2 has none. The
sound is kept either way and *Write it down* does it later. A phrase that fails is tried four times,
then counted, and the transcript says how many are missing.

## Control

2026-12-30, Josh: "the clipboard should have a special control section that keeps it's chain of thought and history of
what it's doing, but make it dismissible, I think it can show notifications from the bottom left task bar comes up if
it's providing direct feedback or talking to the user."

[Control](control.md) works this computer for you. On Windows the clipboard's own window has a mark for it at the bar's
right end; elsewhere there is none.

- **The section** (`ControlPane.tsx`): what was asked, then a line for each thing it saw, thought, said, pressed or held
  back, as it happens, with Stop, and the step it is asking about. Under it, what it did before. ✕ puts the section away
  and Control goes on; the mark on the bar pulses while it works. The history is cleared by a second press.
- **What it thinks** is the line it writes before its commands. A model's hidden reasoning is not shown.
- **What it says and asks** comes up at the main screen's bottom left, over the taskbar (`control.html`). It takes no
  keyboard and is left out of the picture Control sees. Words wait under the pointer and otherwise go by themselves; a
  question stays until it is answered. While the section is open they are read there and nothing comes up.
- **Who may start it**, what it may touch and what is kept: [control.md](control.md).

## Notes on a grid

*Keep on a grid* puts a recording's or a meeting's notes there as a note, in a section you name:
decisions, actions as to-dos, open questions, moments, and the transcript if you tick it (off at
first: what others said goes to a shared grid only when you say so). It goes through the grid's own
tools (`add_note` with a `request_id`, then `update_card`), as the person signed in, so a viewer is
refused and the server stamps who placed it.

From then on the note follows the clipboard, one way, while the clipboard is open. If someone changed
the note on the grid it is not written over: the clipboard says so, and you choose *Leave theirs* or
*Write mine over it* (`gridSync.ts`).

## Checked, and not

- `apps/client/test/camera-layout.test.ts` checks inset bounds, aspect ratios, sizes and split geometry.
- `apps/client/e2e/capture-camera.spec.ts` exercises playback with synthetic camera and display tracks.
- `apps/client/test/capture.test.ts`: names, picks, the notes file, a meeting's note on a grid, a stored clip read as untrusted, the phrase queue, which engine is chosen.
- `apps/client/e2e/clipboard-recordings.spec.ts`: the whole job on a drawn screen and two made-up voices, with the transcriber stood in for: record, note, play back, keep a meeting, put its notes on a grid, a change there kept; every state left; the look at three widths, day and night.
- `apps/server/test/clipboard-speech.test.ts`: who may have a phrase written down, and that nothing is kept.
- `apps/client/src-tauri` unit tests: the two name patterns, what a drag carries and the picture under the pointer, the BMP header, slices, where the strip, the clipboard's window and Control's words stand, which way the clipboard leaves, and what is done about a window whose page is gone.
- `apps/client/e2e/clipboard-window.spec.ts`: the window with a stand-in shell, day and night: the bar and what unfolds, tabs at five widths, contrast, a search, a drop in, a pull out, docking; the bar held still on every frame as it unfolds, the arrow and the cross; an area recorded from it, and the order in which it asks for room; Control asked, followed, answered, put away, stopped and cleared, and its words coming and going, with made-up runs. `test/control.test.ts`: how its lines are said. `test/drop-in.test.ts`: which addresses are read.
- `apps/client/e2e/capture.spec.ts`: the stage, the board and the editor in Chromium, day and night;
  in the app, a capture, a voice note, a pull onto the grid and a recording, on Chromium's stand-in
  screen and microphone.
- SPEC §3 and §7 say what was run in the desktop shell and what was not.
