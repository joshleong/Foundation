# The side menu's signs, a section at rest, its ribbon, and a softer landing

2026-12-27. Made-up people and grids, in Chromium at 2×, by `e2e/quiet-grid.spec.ts`; the text in this Mac's own web view. Each picture is there by day and by night.

- `grids-440`, `grids-300`, `grids-232`: the side menu at three widths. Wide: who is there in colour, who was and when, whose it is, its server. Narrower: the server goes, then the time, the owner, and who was there.
- `section-1-rest`, `section-2-rolled-over`, `section-3-ribbon`: one section left alone, pointed at, and with its menu pressed.
- `placing-1-held`: a card in the hand, and the shaded place it will settle in.
- `text-far-before.png`, `text-far-after.png`: one Text of two lines at 35 %. For the first letter after a line break this web view also gives an empty box at the end of the line above, and the letter was set half way between the two. Taken with this branch's own fix; the one that is in is `linesOf` (`ink/marks.ts`), made for the same cause while this was being built, and it gives the same two lines for this Text.

The ripple is read from the canvas frame by frame in the spec: it comes after the held card's threads are gone, stays under a third of their ink, and ends at nothing.

- `phone-320.png`, `phone-393.png`: the side menu's lists under a finger, in Chromium's phone emulation. Every mark is 44 px and none lies over the next one or over New.

## Checked with `main` at b24b1234c (2026-12-28)

These browser checks fail here and on a clean checkout of that `main`, run the same way on the same Mac (file, then line): agent-connections 8, agent-pane 222, assistant-setup 5, cad-feed 108, cad-object 432/521, capture 141, character-studio 117, chart 41, council 325, design-sweep 39, grid-flow 41, grid-trackpad 9, hosted-app 64, navigator-geometry 18, number-route 141, one-interface 133, people-notes 34, phone 277/345/427/541/703, physical 56/77, plan-grid 141, screens 24, section-agents 86, section-layout 159, section-modes 351, sub-grid 223, timeline-live 120, today 17, trail 61, wheel 70, woodform-kiri 108. Some expect an older app (six kinds of agent where there are seven), and two press Home or Ctrl+A, which do something else on a Mac. The rest were not looked into.

## Checked again with `main` at 4fe6c861 (2026-12-31)

That `main` put a section's neuron view, app and VM back on its face and took its foot away. Both hold: at rest a section is its name, and those three come with the rest when it is pointed at. The pictures here are of the two together. In a section split to under about 380 px they ran the menu past its edge, on `main` too; now they give way first (`e2e/quiet-grid.spec.ts`, 560 to 210 px).

The list above is of the earlier `main` and was not run again, but for the phone's.
