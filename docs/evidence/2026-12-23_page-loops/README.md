# Recorded loops (2026-12-23)

A page card can keep a short silent recording of itself. At rest it plays that, and the page loads only when a person uses the card. An uploaded video can be laid as the same kind of loop.

Pictures by `apps/client/e2e/page-loops.spec.ts`, in Chromium at 2×, drawn without a graphics card, on a server and data of its own. The page in them is made up.

| Picture | What it shows |
|---|---|
| `rest-*` | The recording playing, marked with its date. The page isn't loaded. |
| `hover-*` | Under the pointer: Pause comes up. |
| `opening-*` | Pressed: the page is loading underneath, and the recording stays. |
| `live-*` | The page itself. |
| `unreachable-*` | Nothing answered: the recording plays on, and the card says why. |
| `less-motion-*` | For someone who asks for less motion: the still, and a press to play it. |
| `card-*` | The same page as a card beside a note: its name on its bar, the recording under it. |
| `bare-*` | A video laid as a loop, with no edge or shadow. |
| `far-*` | The whole grid: every loop is a small still. |

A thin black line at the foot of a playing recording is the software renderer's. The same card drawn by Edge on the graphics card had none (0 dark rows against 5).

## What it costs

Two grids of 24 cards of one animated page: one plays 1280×800 VP9 recordings, the other runs the page in frames. Edge on an RTX 5080, one 1440×900 window at 1×, 12 cards on the screen at 260 px wide, 5 s at rest and 5 s panning. CPU is the sum over the browser's processes, where 100 % is one core. Memory is their private bytes. One run each.

| | Playing | CPU at rest | CPU panning | Frames panning | Over 20 ms | Memory |
|---|---|---|---|---|---|---|
| 24 page frames | 13 pages loaded | 121 % | 134 % | 59.9 fps | 0.3 % | 1495 MB |
| Loops, 4 at once | 4 | 20 % | 45 % | 59.9 fps | 0.3 % | 807 MB |
| **Loops, 6 at once** | 6 | 24 % | 47 % | 59.9 fps | 0.3 % | 828 MB |
| Loops, 8 at once | 8 | 29 % | 52 % | 60.1 fps | 0 % | 776 MB |
| Loops, 12 at once | 12 | 32 % | 57 % | 59.9 fps | 0.3 % | 848 MB |
| Loops, 6, stopped while panning | 6 | 22 % | 35 % | 57.4 fps | 4.3 % | 824 MB |

- Playing on through a pan is what shipped: stopping saved some CPU and dropped more frames.
- With only loops moving, Edge drew the page at the recordings' own 30 a second at rest. The frames grid drew 60.
- Decoding was the graphics card's. A computer that decodes on its processor was not measured, which is why the number stays at six though twelve held here.
