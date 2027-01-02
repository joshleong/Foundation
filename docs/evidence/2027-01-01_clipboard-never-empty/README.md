# The clipboard's white sheet, its lost pages, and the way it is put away (2027-01-01)

Josh: "the clipboard tool in the taskbar creates an empty white rounded rectangle on the screen, and can't be removed", and "when dismissing as well according to the icon it should animate to the right".

Everything here ran on GitHub's own Windows machine (Windows Server 2025, one screen of 1024 × 768 at 1×, drawn without a GPU): a check build that is the clipboard alone, or the whole app with no server, and beside it the released 0.3.278.

## The white sheet

Nothing had to be done to bring it up. Each time the released app started, an empty white sheet the size of the clipboard stood on the screen, at the place Windows gives a new window (`05`: started as after an update taken from the tray, with Foundation's own window closed). Windows said the clipboard's window was hidden, and a point on the sheet belonged to whatever was under it, so there was nothing to press. It went when the clipboard was opened from the tray.

The clipboard's window is made hidden, with a shadow and no frame. One step of making it was left out at a time:

| Left out or changed | The sheet |
| --- | --- |
| nothing | there |
| the glass; the glass and the dark; those and the transitions; the see-through window; all of `clipboard::setup` | there |
| the glass asked for only as it opens; the window made far off the screen | there |
| the window shown and hidden once as it is made, where nobody sees it | there |
| the shadow | gone |
| the window cloaked (`DWMWA_CLOAK`) until it is opened | gone |

Why Windows draws it isn't known. The shadow stays, and the window is now cloaked for as long as it is hidden (`clipboard::on_screen`). Share of the screen that is pure white, the whole app, with Foundation's window open and as after an update from the tray (a dialog of that machine's own is up to 5 %):

| | At the start | Opened, put away, glass off and on, put away from the middle, made again hidden |
| --- | --- | --- |
| Released 0.3.278 | 42 %, 43 % | 0 to 5 % |
| Now (`06`) | 0 to 5 % in each of 18 starts | 0 to 5 % |

Foundation's own window, hidden after such an update, was never drawn, before or now. Open, it now and then stayed white for as long as it was watched, in the released app (1 of 8 starts in a row) and in this one: its files had come and its scripts hadn't run. That is another fault, and it is still there (SPEC §7).

## A page that is lost

Found on the way: another way to an empty window that can't be closed. Each was made on purpose, and none was seen to happen by itself.

| What was done | Released 0.3.278 | Now |
| --- | --- | --- |
| The page's scripts are kept out, then the tray's icon is pressed | an empty off-white pane, still there after 8 s (`01`) | put away after 3 s on the screen, and back with everything in it within a second (`03`) |
| The page empties while it is open | not tried | the same |
| A recording's strip is asked for with nothing recording | still there after 8 s | put away after about 3 s |
| WebView2's browser ends, then the tray's icon is pressed | an empty grey pane (`02`) | put away at once, and back in about a second; Foundation's own window, the stage and Control's words too |
| The page's own process ends | not tried | the same |
| The page is lost a fourth time in ten minutes | not tried | it stays away until the tray's icon is pressed, and then opens |

`windows.log` named the window and the cause each time, and nothing was written in the checks where no page was lost.

## While something is recorded

A meeting was recorded from a made-up microphone. The strip's page was ended: it came back with the meeting in it, and the app still refused to quit over it. Then the clipboard's page was emptied: it was put away and not made again, the strip and the meeting went on, and the meeting was stopped from the strip and kept (`04`).

A strip made again hasn't heard of the recording yet. With its page as it was, and the window that records busy for three seconds, it told the app that nothing was recording: the strip stayed away and the app quit over the meeting. It now waits to hear, as long as a quiet recording is given (`captureWindow.tsx`), and the same check passes.

## The glass as it comes back

The whole app was started 18 times and its browser ended once in each. In one, the right end of the clipboard's glass stayed lighter than the rest until the window was drawn again, and in most the window came in white or grey before its page was ready. It now waits for its page to stand on its glass, and is drawn again as it arrives and once the glass has settled. Drawn only as it arrived, 3 of 18 starts were uneven; with the second, 1 of 36, a strip at the right end that goes when the clipboard is next opened. It is rarer, not gone, and only after the browser under the window has ended.

## The slide

Read off the window's place as it went, every change of it.

| | |
| --- | --- |
| Opening, three times | from the screen's right edge to where it stands, never backwards, in 266 to 304 ms |
| Put away by the tray's icon, three times | off the right edge, in 184 to 203 ms |
| By the arrow, Esc and Alt+F4 | the same |
| Pressed again on the way, either way | it turns round from where it is |
| Eleven presses, 45 ms apart | put away, as it should be |
| Standing in the middle of the screen | 72 px to the right, fading, and back the same way to the same place |
| Windows' animations switched off | it goes and comes at once |
| Forty quick openings, asking every window after each whether it answers | all did, here and in the released app |

## Not seen

The sheet on a computer of Josh's own, an update from one release to the next, a computer with a graphics card, two screens, a screen at another scale, ChatForm's own window coming back, a Mac (its code compiles and its tests pass).
