# The Mac app, in its own window

2026-12-28. An Apple silicon Mac, macOS 26.6. The release build of the desktop app under its own name, ports and data, with a made-up person signed in. It was opened as the Dock opens an app, with macOS's bare PATH.

| Found | Before | After |
| --- | --- | --- |
| Opened from the Dock, the server looks for Claude Code | "isn't on this computer's PATH", though it is in `~/.local/bin` | the server's log reads `agent Claude Code (subscription)` |
| Window closed, then a click on the Dock icon | no window | the window is back |
| Window closed while in full screen | its full-screen space stays, empty but for the menu bar's strip | nothing is left on screen, and the Dock brings the window back at its ordinary size |
| Leaving full screen, then the keyboard | the page has lost it: Tab starts again at the top and keys do nothing until a click | fixed in code, not yet seen in the app |
| The bar in full screen | 84 px kept for lights that aren't there | the bar starts at the edge (`full-screen-bar.jpg`) |
| Notes drawn small on a grid | words broken in the middle (`notes-small-before.jpg`) | whole words (`notes-small-after.jpg`) |
| The window's lights | 6 px above the bar's middle | on it |

An app whose window was closed took an update by itself, from 0.3.0 to the released 0.3.255, from GitHub. It was an early check copy, not the installed app.

**Not tried:** the tray's menu (changed, but not looked at), an Intel Mac, a huddle's microphone and camera, fingers on the trackpad, a second display. The word-breaking does not happen in Playwright's WebKit, so a unit test holds it (`apps/client/test/ink.test.ts`).
