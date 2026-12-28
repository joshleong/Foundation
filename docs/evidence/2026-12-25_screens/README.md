# Screens, 2026-12-25

Checked on a cloud Linux machine, in Chromium through Playwright, on the dev server (client :1430,
server :4410, a fresh data folder). Two browsers: a 1600×900 "wall" (the room's display, its own
cookie jar) and Ada at 1440×900, signed in.

| Picture | What it shows |
|---|---|
| `01_wall-shows-a-code.png` | The wall opened `#/screen`: Foundation · Screen and a six-character code |
| `02_ada-pairs-in-the-clipboard.png` | Ada's Clipboard → Screens → Pair a screen: the code, "Review wall", Vibe Board |
| `03_wall-paired-at-rest.png` | Paired: the wall rests on its name |
| `04_ada-shows-the-grid.png` | Ada picks Fan programme and presses Show: "Showing Fan programme · by Ada" |
| `05_wall-shows-the-grid.png` | The wall draws the grid, no chrome, the grid's name in the corner |
| `06_wall-follows-a-new-card.png` | Ada added a card through the board's tools; it arrived on the wall and the wall framed it again |
| `07_wall-stopped.png` | Stop: the wall is back at rest |
| `design-*.png` | `#/design` → Screens in the room, the pane at 560/400/260 px and the display's faces, by day and night |

What the run printed:

```text
wall shows code 3MRHMM
paired: the wall rests on its name
wall draws the grid with 2 cards
wall followed the new card: 3 cards
wall reads its grid 200 | company 404 | chat 403 | write 403 | screens list 403
wall socket closed /sync/fan-programme   (×3: the server closed it on Stop; its reconnects were refused)
stopped: the wall rests on its name again
wall reads the grid after stop 404
wall was refused: 401 GET /api/screens/me ×2 (before its hello), 403 /api/capabilities, /api/apps,
                  /api/characters, /api/prefs (decoration the grid draws without)
```

## Follow me (`follow/`)

From `e2e/screens.spec.ts` (Kai at 1440×900, the wall at 1920×1080): `01` Kai frames one card with a
pill saying *Review wall follows your view*; `02` the wall has the same card in its middle; `03` Kai
presents; `04` the wall steps with it, without the presenter's chrome. The wall never reloaded in
between, and went back to the whole grid on Stop.

2026-12-26, the same spec: `05` Kai opens a picture full size and the wall shows it; `06` Kai picks one
section in the pane; `07` the wall frames that section. It also zooms the wall by hand (Kai's view is back
within 15 s, though Kai hasn't moved) and drops Kai's grid sockets (the wall stays where it was, then
follows again). `wall reads its grid` above is from before the wall's reads were narrowed: it is now refused
the grid's history, and any other grid answers 403.

Not run here: a real Vibe Board, TV or second computer on a LAN, and the desktop app's tray window
(the same `ClipBoard` component as the top bar's tool).
