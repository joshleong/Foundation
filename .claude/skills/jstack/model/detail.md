# Detail: what makes a model read as real

The person's most frequent note on a first-pass model is "still too simple". The difference
between a block and a machine is never one big thing. It is the fifty small ones below, each of
which is a part with a job.

## Sizes

Say the size before starting, and do not start the largest without asking.

| Size | Parts | Typical work |
|---|---|---|
| Figure | 40 to 80 | one mechanism in a card |
| Hero | 80 to 150 | a product, a robot, a vehicle |
| Scene | many models | an install, a station, a building: placed models, checked by its plan's sweep |

A part is something that would be a separate piece of material and sits on another part. Write the
part list before any geometry. For a window unit that is a wall section with its sill, stool and
casing, both sashes, the meeting rail, the locks, the unit's grille, filter door, control strip
and foot with its seam and vents, the seal strip, the fasteners, the cord and the receptacle.

## The detail pass, in order

1. **Junctions.** Wherever two forms meet, something happens: a fillet, a fairing, a flange, a
   collar, a boss. A boom is lofted into its pod; a tube does not simply end in a box. Zoom
   4× on every junction and add the real part that is missing.
2. **Where parts meet there is a fastener, a seam or a drain.** Screws, rivets, clips, gaskets,
   weld beads. Their positions come from a rule (a pitch along an edge, a pattern on a flange)
   and the rule is in the model, so a test can hold it.
3. **Edges.** No sharp edge on a made thing. A small bevel (about 0.6 mm on a board edge) catches
   light and separates faces. Fillet before shell.
4. **Seams and panel lines.** A shell has a parting line; a skin has panel lines and hinge gaps;
   a door has a reveal. A seam wraps its corners and ends on the silhouette.
5. **Small hardware.** The things an engineer would look for: ports with their collars, vents,
   drains, lights, a probe, handles, feet, labels and stencils, the plug on the cord.
6. **Material and finish.** Finish is applied in real units by the material, never as a texture
   painted on one part. Matte where the thing is matte (soldermask is rough and has no clear
   coat). Plated holes have barrels; laminates have plies; a cast part and a machined face differ.
7. **What it is made by.** A sheet-metal part has bend reliefs and a constant thickness. A moulded
   part has draft and ribs. A machined part has tool radii in its inside corners. If the process
   could not make the shape, the shape is wrong.
8. **Volume and ground.** Real thickness everywhere. The thing stands on something; a soft contact
   shadow sits under the base and under anything lifted.

## Drawing it (figures and isometric scenes)

- **The object is the explanation.** Not boxes, arrows and labels: the real thing doing the real
  job, close enough that the reader recognises it and believes it. Say in one sentence what moves
  and what that means.
- **Solids, not wireframes.** Filled, painted back to front in true painter's order. Split
  anything that wraps another part: back half, the part, front half.
- **Details are small and resolve.** Every line ends on a stroke, a dot or an outline. A texture
  ends on an edge or fades out. Line ends that stop in the middle of a face: 0.
- **One light.** A lighter top, two side tones, one hairline edge. Tones are mixes of the page's
  ink into its paper, read from the tokens, so the figure follows the theme. Nothing is
  hard-coded.
- **One colour.** The figure is monochrome; the one accent marks the part the reader should watch.
  A state is shown by motion and a readout, not by red and blue.
- **Truth.** Every size, rating and readout comes from the project's own data. A target is
  captioned as a target. The model is a small pure module that drives the motion, the readout and
  the caption together.
- **Composition.** The object fills 55 to 65 % of its card. Scale is consistent across a set. It
  reads at 390 px wide.
- **Motion.** Eased or sprung, calm. An idle tour plays until touched, then the figure follows the
  pointer and keyboard. It stops offscreen and holds still under reduced motion.
- **Labels.** In a figure of one mechanism: no leader lines, balloons or floating labels. The
  figure number, title, hint and live readout sit at the card's corners, the legend and caption
  under it.

## Verify

- Capture at desktop and at 390 px, in each theme, at rest and mid-motion. Read every picture.
- Zoom 4× on every junction and on every bare face. A bare face larger than a hand is
  a question: what is really there?
- Compare with the reference side by side and list what differs.
- Then the machine checks of `playbooks/model.md`, step 8, again.
