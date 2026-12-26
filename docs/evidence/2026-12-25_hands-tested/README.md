# Hands, tried end to end (2026-12-25)

Josh: "I can't check here, test yourself". No person's hand was in front of a camera. A jointed 3D hand model stood in for
one (the WebXR generic hand, used on the test machine only and not kept here): its fingers close to a known gap, and its
picture went through the camera, the real tracker and the page on a kept grid. GitHub's runner, software drawing.

What it found, and what changed:

| | Before | After |
|---|---|---|
| The cursor's move as the fingers close, from three sides | 72 to 116 px | 5 to 14 px |
| A pinch over a card carries it | 1 side of 3 | 3 of 3 |
| A pinch on the paper pulls the grid | 0 of 3 | 3 of 3, as far as the hand moved |
| Two hands zoom | 3 of 3 | 3 of 3, by as much as they part |
| Pinched hands read as pinched, over 27 angles | 72 % | 91 % |
| Holds by an open, half closed, flat or pointing hand moving about | 0 | 0 |

- `carry-before`, `carry-after`: the same pinch on the same card, the hand turned 23 degrees.
- `card-down-after`: the table after it was let go. `zoom-after`: both hands holding.
- `tracked-poses`: a few of the poses, with the points the tracker found.

Also run: the hand button on a production build, which had only been tried on the development server.

Still so: a closed fist sometimes holds, because nothing in the points tells it from a pinch without refusing real
pinches. A small, far hand leaning at the camera was lost at the bottom left of the picture; the other 35 reaches to a corner were not. The tracker took 60 to
100 ms a picture there. On a Windows desktop with its graphics card left out it started in 0.5 s and took 69 ms a picture
(88 ms at the 95th percentile), for one hand or two: about 14 a second. With the graphics card it is not measured.
