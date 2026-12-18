# The capture clipboard

Josh, 2026-12-17: "a better version of the screen snapshot tool I use every time to reticle select a
portion of the screen, save the screenshot to my desktop, and then upload it to something like
chatgpt or claude … a temporary clipboard that shows up as a top right tool in Foundation, that
captures everything, allows me to voice over notes on it, mark it up if I want to … and stores that
in a visual clipboard that makes it easy to drag it into foundation, drag it into another app."

A capture is picked from the screen, lands on a clipboard, can be marked up, written on and talked
over, and is pulled from there onto a grid or into another app. It is also written into the
Screenshots folder.

## Where it is

| Surface | What it is |
|---|---|
| The top bar's **Clipboard** tool | The board in the right-hand pane of Foundation's window (`shell/Tools.tsx`). Foundation line only; Beta's bar is as it was. |
| The **tray icon** | Foundation in the taskbar's corner. A press opens the small window; its menu has New capture, Record a video, Clipboard, Open Foundation, Screenshots folder, the Win+Shift+S switch and Quit. A double press opens Foundation. |
| The **small window** (`clipboard.html`) | Foundation folded down to the same board, in the corner above the taskbar. Opens from the tray and after a capture. |
| The **stage** (`capture.html`) | The screen under the pointer, held still, with a bar to choose Region, Window or Screen and Picture or Video. While a video records it folds into a pill with Stop, kept out of the recording. |

Closing Foundation's window leaves it in the tray; Quit is in the tray's menu. A second launch
shows the window again, as before.

## The clip

One shape, in `apps/client/src/capture/clip.ts`: a `Clip` has an id, a kind (image or video), when
it was taken, its size, its file name in Screenshots, where it came from (`ClipSource`: how it was
picked, the window's title and program, the pick's rectangle on its screen, the screen's scale), a
note, its marks, and a voice note's or a video's length. A `Mark` is a tool (pen, arrow, box, text),
one of six fixed inks, and points in the capture's own pixels.

The clipboard is kept by the page, in the origin's IndexedDB (`store.ts`), newest first, at most 40
clips. Foundation's window, the small window and the stage are the same origin, so they share it,
and a `BroadcastChannel` tells the others when one changes it. It is this device's and this
person's: nothing is sent anywhere until a person drags a clip out. A stored clip is read back as
untrusted (`parseClip`).

Each clip keeps its capture as taken (`original`) and the picture with its marks drawn in
(`image`). Both the marks on the editor's screen and the saved picture are drawn by one painter
(`marks.ts`), so what is saved is what was drawn. Marks stay marks: Undo takes the last one back.

## What a drag carries

- the picture with its marks drawn in (or the video);
- the voice note, if one was recorded;
- a notes file (`notesMarkdown`): the person's note first, then any words written on the picture,
  then what the capture is (file, time, size, how it was picked, the window and program).

Onto a grid they arrive as dropped files and become cards through the same intake as any dropped
file (`lib/ingest.ts`): an upload that is archived, never deleted. In Foundation's desktop app the
drag is the system's own (`clip_drag`), so it goes into any program that takes files. In a browser
the page's drag carries the files to the grid in the same tab.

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
- **The stage and the small window** are made hidden at launch, so a press meets a loaded page. The
  stage is shown only once it has painted the grab.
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
  the window shows or a capture is in hand.

A page with no such shell (a browser tab, Foundation Beta) asks the browser's own "choose what to
share" for one frame and lays the same stage over the page; it has no folder to write to and no
tray.

## Video

The stage's Video records what the system's own picker is given, until Stop. A region picked on the
stage is cut out of the screen as it records, when the screen chosen in the picker is the one the
region was picked on; a window or a screen is recorded whole. Voice can be recorded with it.

## Checked, and not

- `apps/client/test/capture.test.ts`: names, picks, the notes file, a stored clip read as untrusted.
- `apps/client/src-tauri` unit tests: the two name patterns, what a drag carries, the BMP header.
- `apps/client/e2e/capture.spec.ts`: the stage, the board and the editor in Chromium, day and night;
  in the app, a capture, a voice note, a pull onto the grid and a video, on Chromium's stand-in
  screen and microphone.
- SPEC §3 and §7 say what was run in the desktop shell and what was not.
