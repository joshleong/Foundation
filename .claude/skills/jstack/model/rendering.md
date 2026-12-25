# Rendering a working view

Pick the task the image must let someone do. Can they see the gap, follow a flow, select the
failed part, or understand a sequence? Save a baseline from the actual view. Reuse the model
revision, pose, camera, crop, output size, time and seed for comparisons except for the variable
under study. Compare at delivery size and close up.

## Find where the picture went wrong

| Symptom | First check |
|---|---|
| Parts disappear, float or read as a block | Inspect the silhouette and a section under neutral light. Check units, transforms, clipping, normals and the real joins. Change geometry at its source. |
| A surface looks flat or plastic | Isolate material, light and exposure. Look for a highlight following the edge, roughness at the right scale, contact at the base and separation between adjacent materials. Check colour conversion from texture to output. |
| Lines shimmer or merge | Compare a flat face at a grazing angle, a crease, a silhouette and a depth step in motion. Check depth precision and sampling at the displayed pixel density. |
| An overlay looks convincing but tells the wrong story | Trace one value by part ID, units, coordinate frame and time from the source to the pixel and legend. Check reversed, zero and unknown flow. Keep the same scale across comparisons or disclose the change. |

## Drive it

- **Interactive stage.** Pick a known part immediately after a camera change, before the next
  paint. Then orbit, resize the panel, pick again and clear. The hit test, highlight, inspector
  and annotations should agree on the part through every transform. Keep enough surrounding
  geometry visible to locate it. Try the return from a covered view.
- **Motion or film.** Scrub through a contact, a cut and the fastest move where present. Inspect
  intermediate frames for sliding, popping, lost occlusion and camera jumps. Match playback to
  the model clock and label exaggerated motion or speed. Inspect the delivered file alongside
  the preview at matching frames, including the first and last.
- **Performance.** Time first use and view switches separately from steady motion. Replay the
  same gesture and count actual draws. Report the longest frame interval and the count outside
  the project's budget alongside typical timing. An average can hide a hitch. Check idle and
  covered draws, then wake the view and verify the changed frame and pick. Repeat the baseline
  and check visual detail at the same zoom (`skills/benchmark-checklist.md`).

Keep matched captures or a short clip with the action and the difference visible. State the
renderer and surface tested, including any software fallback. Identify gaps in native or export
coverage.
