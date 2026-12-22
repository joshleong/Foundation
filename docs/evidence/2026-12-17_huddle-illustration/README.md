# Huddle on the coast

[The earlier lobby](../2026-12-17_huddle-name-pills/white.png) used one generic outline for every guest. The new lobby keeps the title and search in open sky, leaves space for the train on the right and lets the scene fade before the invitation pills. The portraits end at the controls.

| On this device | Daylight | Moonlight |
| --- | --- | --- |
| Grey follows the room | [White](day.png) | [Graphite](night.png) |
| Saturated paper keeps its scene | [Yellow at night](yellow.jpg) | [Deep blue by day](blue.jpg) |

The [Grid example](grid.png) shows a sent invitation with test participants. Compare the [260 px](narrow.jpg), [400 px](compact.jpg) and [560 px](short.jpg) cards. The smallest cards show icons for actions with accessible names and tooltips. Recording keeps a visible label.

## Browser checks

- Checked the Chat gallery at `#/design/chat` in day and night. The three sample people have distinct profiles. Each of the five drawings can recur across names. A chosen character still takes precedence.
- Checked 28 widths from 260 to 1100 px and 12 heights from 360 to 650 px in daylight. In all 336 combinations the example fit the lobby and the line met the dock within one CSS pixel.
- All seven tests in `huddle-lobby`, `meeting-work`, `device-timeline` and `shared-council-visibility` passed. They cover the illustrations, left alignment, invitation pills, paging, keyboard use, paper choices, device access, muted joins, Council availability and local replay.
- Used temporary data, fictional accounts and simulated devices. The packaged desktop app was not checked.

## Artwork

The built-in image generator made the [daylight coast](../../../apps/client/src/panels/huddle-coast.webp) and a [moonlit edit](../../../apps/client/src/panels/huddle-coast-night.webp) from it. Both are 1536 × 1024 WebP assets bundled with the client. The [five profiles](../../../apps/client/src/panels/GuestSilhouette.tsx) are drawn as SVG paths and use the card’s ink.

<details>
<summary>Daylight prompt</summary>

```text
Use case: illustration-story
Asset type: original full-bleed background artwork, a landscape 3:2 travel print with absolutely no lettering.
Primary request: Looking across a sparkling sea in a beautiful optimistic coastal solarpunk future. The great appeal is the balance between a vast white sky on the left and an exquisite lush vertical garden city on the right.
Composition: Asymmetrical. Reserve the entire upper left quadrant and the left half of the sky as very quiet nearly pure white negative space, open to the top and left edges. Sky becomes airy pale cyan at right. A small golden sun touches the clear sky near two-thirds across the image. Horizon at 58% height. Hazy distant mountain islands and a few tiny white wind turbines recede into sea mist. All major architectural interest at middle right to right edge. The nearest soaring building is cropped by the right edge. A slender elevated train line with a tiny elegant commuter train sweeps in a graceful curve from the right around the turquoise bay into the distance.
Architecture: A right-side cluster of tall sculptural white terraced glass towers with cascading hanging gardens, elegantly curved blue photovoltaic canopies, sunlit leafy emerald foliage, a warm golden glint through the trees.
Medium: sophisticated editorial travel illustration, delicate hand-inked architectural drawing under painterly screenprinted washes, slightly toothy white paper, a strong readable composition even at 500 pixels with beautifully observed miniature details on close inspection. Clean airy contemporary shapes, layered atmospheric perspective, gently dappled shadows in blue, a restrained palette of bright paper white, aquamarine, teal, mint and cobalt, rich leafy greens, a few bright accents of golden sunshine. Serene morning optimism.
Constraints: Scene only, no people, no lettering anywhere, no signage, no typography, no logo, no border, no graphic elements, no watermark, no UI, no photorealism, no busy line noise.
```

</details>

<details>
<summary>Moonlight prompt</summary>

```text
Use case: precise-object-edit
Image 1 is the edit target, an original illustrated solarpunk coastal landscape. Create the exact same illustration after nightfall. Change only the time of day, lighting and colors, keeping the entire composition, position and drawing of all architectural and landscape features, the shoreline, mountains, plants, solar canopies, train, windows, track and viewpoint registered to the original. Same landscape 3:2 canvas, same full bleed, no cropping.
The upper left quadrant and left half of the sky are almost pure black with just a hint of deep midnight blue, a quiet open area for a white title to be added later. Give the sky tiny scattered pinprick stars, mostly on the right, a soft indigo glow toward the far horizon, and a small luminous pearl moon of exactly the same size at the location of the sun. Keep this a true deep night scene. Bring the cascading terraces to life with warm honey-colored light spilling from tiny lit windows and delicate lanterns nestled among the deep emerald hanging gardens on the right. The train's windows glow warmly. Let silver moonlight trace the architectural edges, solar panels, waterfall and foliage in atmospheric deep indigo and luminous turquoise. A few golden and turquoise reflections ripple across the deep midnight ocean, with a scattering of glints on the water. Preserve the refined hand-inked travel print and painterly screenprinted texture. Quiet, magical, lived-in and hopeful. No text, UI, people, lettering, signage, border, watermark or added objects.
```

</details>
