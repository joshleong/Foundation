# Screen and camera on the Clipboard

The local checkout was read-only. Checks used the capture revision at b8f6301c and an in-memory
overlay of the changed files. The full Foundation application and installed desktop release were
not used for these checks.

- The TypeScript compiler checked the client project with no diagnostics.
- Nine capture and geometry tests and five client design checks passed with TypeScript compiled in memory.
- The new Playwright spec passed a separate TypeScript check.
- In Chrome, an isolated rendering of CaptureDemo, the live Clipboard and Stage used two simulated
  cameras and a simulated screen. The browser's real MediaRecorder and IndexedDB were used.
  The room view moved over a still screen. The second camera appeared alongside the screen.
  Both layouts were present in the thumbnails and the saved WebMs after reopening. Switching to
  Picture released the preview. Denial followed by Retry, discard and a simulated disconnect were
  exercised. Discard left the clip count unchanged. Disconnect kept the partial take and left no
  live source tracks.
- After pausing at 0:05 the clock stayed at 0:05 until resume. The saved video and the board
  showed 0:11. The editor linked to the same blob with the clip's WebM file name.
- A drag across the real Stage in Chrome with simulated desktop shell calls recorded a 243 × 111
  region with a camera in the bottom right. The controls fit the 340 × 64 simulated pill.
- The panel was inspected at 260, 400 and 560 px and the stage in both day and night.
- A physical camera was listed by Windows. Real camera frames, microphone input, the Windows
  share dialog, the native pill and the packaged application still need a device check.
  For that check, open Clipboard → Video, turn on Camera, select the device and verify the preview.
  Record a region of the same monitor with Voice on. Pause, resume and stop. Play the file in
  Screenshots, checking for motion from both views and sound. Repeat with a window and Side by side.
- Installation could not write the lockfile. The regular test runner could not spawn its workers.
  The new Playwright spec was not run by that runner. For a full checkout run the capture specs
  with `npm run e2e -w @foundation/client -- capture`.
