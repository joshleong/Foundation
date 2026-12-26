# Continuous cards, hands and quick voice (2026-12-25)

Josh: "the tables have a hard time progressively rendering … I think we need to make some serious procedural and
parametric rendering system for many of the text objects and primitives". The brief is §0.82 in `docs/spec-history.md`.

Taken on the kept grid `product-bom` in a headless browser on software drawing.

- `table-sizes-before-after-*`: one table at 50, 42, 34 and 18 % of its size. Left, `main` at `6e17f68a`; right, this change.
- `sizes-*`, `kinds-*`: the specimens on `#/design`, Card bars: a table at five sizes; a chart, a panel and a text card at three.
- `hands-day-night`: the hand rings and the camera's card on `#/design`.
- `hand-open`, `hand-pinch`: the camera is a stand-in that shows a drawn hand, read by the real tracker. The ring is seen to
  close. That a pinch carries a card is checked with made-up points. No person's hand has been tried.
- `voice-reading`: a sentence the page can't read, waiting on a stand-in for the model.
- `beta-as-it-was`: Foundation Beta keeps its bars.

Nine tables sent to one section by voice, on a GitHub runner (software drawing), three runs each. From the last word to the
first frame with the cards in the air: the production build 0.54 to 0.61 s before the redraw waited for that frame and the
pictures left out the cells under their canvas, 0.18 to 0.25 s after; the development server 0.29 to 0.77 s before, 0.35 to
0.38 s after. All down in the production build: 1.14 to 1.18 s before, 0.99 to 1.18 s after. Not measured on a real GPU.
