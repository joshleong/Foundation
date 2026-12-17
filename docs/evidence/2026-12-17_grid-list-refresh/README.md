# Seeing another client's Grid

Two browser sessions used the same test account on a local Foundation server.
The first opened Today. The second created a Grid with a long title.
Before the change the new row was absent after 31 seconds of browser clock time.
After the change it appeared and opened the correct Grid.

The first client began renaming that Grid and left the input focused.
The second created another Grid. The first client made no list requests
during the next 31 seconds in the open Grid. Returning to the window
triggered one read across the visibility and focus events. The second row
appeared and the open Grid, draft name and focus stayed in place.

The regression in `apps/client/e2e/grid-list-refresh.spec.ts` passed twice
on the development server. It exercises the list shared by the Grid creation
and import paths. It does not test the transfer of media.
