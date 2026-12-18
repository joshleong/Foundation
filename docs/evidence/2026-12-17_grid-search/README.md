# Finding a Grid by title

Before the change, typing “Illustrated assembly” in the command bar on Today
selected “Ask the agent” even though the matching Grid was visible in All Grids.
The first browser assertion failed on that selection.

After the change, all three checks in `apps/client/e2e/grid-search.spec.ts`
passed with a fresh local server and development client. The checks create
synthetic Grids through the board API. They simulate shared capabilities and
full-text search responses in Chromium.

- [Day, shared](day.png) shows the selected title. Enter opened the expected
  Grid. The client made zero full-text search requests.
- [Night, full](night.png) shows a title and a separate matching card.
  The server also returned the Grid itself. It appeared once and Enter opened it.
- In the third check, a cached title from another account stayed out of search.
  Enter left the command bar open. When a fresh list arrived, the visible child
  showed its parent. Notes and internal Grids stayed out. A subsequent access
  refusal removed the title.

The three tests in `apps/client/test/gridSearch.test.ts` also passed. They
cover match order, punctuation, Unicode, distinct Grids with the same title
and preserving cards and files when merging results.

The browser checks exercise navigation to a Grid after creation. They do
not verify media transfer or a live hosted deployment.
