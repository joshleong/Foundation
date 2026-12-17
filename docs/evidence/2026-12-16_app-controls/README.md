# Wiring an app into a Grid

Stock count publishes rows before it can receive a reorder level. The original **Save** button gave no indication that a connected input was waiting. The bar now says **Save to receive** and names the input in its tip. Confirming the host allows delivery. The wire count then opens the app’s Neuron view.

## Using a card

The design page uses the same bar and connection control as the Grid. Each example shows an input waiting, the confirmation and two attached wires. Full screen, More and Remove remain available throughout.

| Local Chromium | Day | Night |
| --- | --- | --- |
| Previous controls | ![Previous Save buttons by day](before-day.png) | ![Previous Save buttons at night](before-night.png) |
| 240 px | ![Narrow app by day](06_design-save-app-240-day.png) | ![Narrow app at night](06_design-save-app-240-night.png) |
| 400 px | ![App by day](06_design-save-app-400-day.png) | ![App at night](06_design-save-app-400-night.png) |

The automated check tests the centre of every button in those three rows at widths of 240, 260, 400 and 560 px. At full and half zoom, the browser hit the intended button in both themes. On a narrow card the name shortens. The full app address, including the protocol and port, wraps below the question and needs no scrolling.

A long Grid name previously [spilled beyond its label](before-grid-tip-night.png). All Grids now wraps the instructions within the tip in [day](grid-tip-day.png) and [night](grid-tip-night.png). The menu test measures the width of the rendered text against the tip.

## One round trip

1. Run `npm run e2e -w @foundation/client -- app-bridge.spec.ts`. This uses a local Grid, synthetic people and the repository’s Stock count example on a separate origin.
2. [Change an item count](01_a-press-in-the-app-is-on-the-wire-night.png) and [read it in the table](02_the-table-has-the-apps-rows-night.png). The app can send rows.
3. Wire in a reorder level of 5. Escape cancels the first trust question. Pressing Enter and then Tab checks that moving focus away also cancels. Stock count receives no number until the user [confirms the host](03_save-asks-for-trust-night.png).
4. [The app and table mark two low items](04_saved-both-ways-night.png). Increase the valve count and change the reorder level to 7. [Three items are low after reload](05_saved-both-ways-day.png).
5. Press the wire count. Neuron view opens on the app with one input and one output. Escape returns to the app, which still shows 7.

## Visual assessment

Subjective scores out of ten for the app controls. The original design sample showed two separate buttons and omitted the connected state.

| Criterion | Before | After |
| --- | --- | --- |
| Explains why the app has no input | 3 | 9 |
| Hierarchy | 5 | 8 |
| Alignment | 7 | 9 |
| Density | 5 | 8 |
| Wording | 4 | 9 |
| Narrow widths | 4 | 8 |
| States | 4 | 9 |

See the earlier checks for [card and CAD layout](../2026-12-16_inset-bars/) and [selected Grid contrast](../2026-12-16_grid-contrast/). These images are from a local browser. Hosted deployments, native Rune and the packaged desktop app were outside this check.
