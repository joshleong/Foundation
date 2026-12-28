# Hands

A person's hands in front of the camera, moving the grid. It starts only from the hand button in the bottom bar and stops with it, with Esc, or when the window is hidden.

- `gesture.ts` reads 21 points a hand as a hold, a drag, a drop or a zoom. Pure; `test/hands.test.ts`, on made-up hands and on points the tracker found on a jointed hand model (`test/hands-seen.json`). A closed fist can hold too: nothing in the points tells it from a pinch without refusing real ones.
- `control.ts` does that to the grid. It reaches a card's bar and the paper, and nothing else: no button is ever pressed.
- `tracker.worker.ts` finds the points, in a worker, on this device. A picture goes from the camera to the worker and is dropped there. The worker fetches only Foundation's own files, which is where its wasm and its model are. `tracker.ts` opens it, and a build of Foundation Beta leaves that file out (`vite.config.ts`), so Beta carries no wasm and no model.
- `session.ts` turns it on and off: the camera, the worker and the grid put together.
- `Hands.tsx` is the button, the camera's small picture and the cursors.

## What is in here that isn't ours

| | Source | Licence |
|---|---|---|
| `@mediapipe/tasks-vision` 0.10.35 | npm, by Google | Apache-2.0 |
| `hand_landmarker.task` (float16, version 1, 7,819,105 bytes, SHA-256 `fbc2a300…3607cde1`) | `storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/` | Apache-2.0 |

**Keep the package at 0.10.35.** 1.5.0 sends metrics about each use to Google (its README and NOTICE say so, and there is no option to turn it off). 0.10.35 has no such code. `test/hands.test.ts` fails if a version that names Google's log address is installed.
