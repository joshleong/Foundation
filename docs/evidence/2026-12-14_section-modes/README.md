# A section's three modes: Grid, Flow, Free (2026-12-14)

SPEC §0.78, DESIGN §5 *A section's three modes*, plan card `section-modes`.

Pictures 01 to 16 are written by `apps/client/e2e/section-modes.spec.ts` (Chromium, 1440 × 900, two windows of one
person, real drags and wheel; the `2x` ones at twice the pixels). 20 to 24 are the example grid built by
`scripts/section-modes-example.mjs` on a scratch stage, with a stand-in conversation (`#motor-build`, three messages
written by the stage's test person). 30 to 32 are `#/design`. All content is synthetic.

| Picture | What it shows |
|---|---|
| `01_switch-*`, `02_switch-*-2x-night`, `14_switch-*-2x-day` | The switch with each mode in force: one filled pick. `02_switch-free-flow-pointed-at` is a pick under the pointer |
| `03_flow-pinned-right-at-rest-night` | Flow at 100 %: a note pinned right at the section's height, the scroll bar, *Ctrl + scroll · n more below* |
| `04_flow-scrolled-pinned-stays-night` | After Ctrl + wheel: the flow moved, the pinned card did not, the grid did not zoom |
| `05_flow-thumb-pulled-night` | The scroll bar's thumb while it is pulled |
| `06_flow-*-2x-night`, `15_flow-*-2x-day` | Close-ups of the pill at the foot and of the bar |
| `07_flow-carry-lands-here-night`, `16_…-day` | A card carried in Flow: both pin bands, the mode's chip, the others already wrapped around its slot |
| `08_free-held-past-the-edge-night`, `09_free-all-inside-night` | Free: a card let go past the edge; the section then draws every card inside it |
| `10_free-into-flow-held`, `11_flow-into-free-held`, `12_flow-into-grid-held` | A card carried between sections in different modes: its landing drawn in the section it is over |
| `13_flow-and-free-day` | Both by day |
| `20`, `23` | The example grid: *Reading room* (Flow), *Parts wall* (Grid), *Pin board* (Free), night and day |
| `21`, `22`, `24` | *Reading room* in use: contents pinned left, the page of notes, `#motor-build` pinned right; `22` after Ctrl + scroll |
| `30`, `31`, `32` | `#/design`: the switch at 800 and 360 wide, a Flow section, the landing mark |
| `33_free-as-left-night`, `34_grid-as-left-night` | One section in Free with a card put somewhere of its own, then in Grid: each mode as it was left, and Free again the same (checked by position in `e2e/section-modes.spec.ts`) |

Before, on `origin/main` at `79ba9a1c` (seen on the same scratch server, not kept as pictures): a Free section cut a
card at its right and bottom edges with its fit at 1 and nothing said; a note carried from a Grid section into a Free
one landed 292 px wide where its ghost was 244; a note in a Free section that was not in front could not be picked up.

Not checked: the desktop window, WebKit, a trackpad, Rune, the frames run for a scrolling section (SPEC §7).
