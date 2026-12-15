# See the grid beneath both side panels

The left menu and right pane now use one glass surface: 48% paper, 8 px blur. The previous left menu used 72% paper and 18 px blur; the right edge clipped the grid and the tool pane and pinned chat each painted an opaque face. Cards now continue beneath both desktop edges. A pinned conversation has a transparent face, with stronger backing behind its header and composer. No layout, credentials, server behavior or live-call code changed.

The data shape is two role tokens (`--glass-panel-fill`, `--glass-panel-blur`), resolved in every paper theme. No new application state. Subtraction removed the side clipping and the pinned conversation's duplicate opaque surface; the pane owns the only filter.

## Matched before and after

These are a running local grid with real starter cards and an actual pinned ChatForm conversation. The requested `design/main` test name is normalized by ChatForm to `design-main`. They contain throwaway test accounts, not the user's messages. Before pictures reapply the exact previous side mask, fills and blur to the same scene; after pictures remove those overrides. The camera, panel widths and conversation stay fixed. Captures are at 2× device scale.

| Surface | Before | After |
| --- | --- | --- |
| Left, day | ![](before-light-left.png) | ![](after-light-left.png) |
| Right conversation, day | ![](before-light-right.png) | ![](after-light-right.png) |
| Left, night | ![](before-dark-left.png) | ![](after-dark-left.png) |
| Right conversation, night | ![](before-dark-right.png) | ![](after-dark-right.png) |

Full scenes: [day before](before-light.png), [day after](panels-light-400.png), [night before](before-dark.png), [night after](panels-dark-400.png). The panel widths are 400 px in those pairs, within a 1720×1000 viewport. Additional scenes cover 260 and 560 px, 100% grid scale and approximately 51% scale. `specimen-light.png` and `specimen-dark.png` show the floor specimen first. The composer close-ups show keyboard focus and a typed, unsent draft.

## Verification

- `e2e/panel-glass.spec.ts`: **2 passed (49.8 s)** on the final run; day and night, both panes at 260/400/560 px; computed fill and blur, no side mask, close control on top at its center, close by pointer, focus and type into the composer. At 400 px it captures each pane with cards visible, hides only `.world` (the cards, not the dot background), captures again, and requires different image bytes for **each** pane. This checks actual grid contribution beneath both panels.
- `npm test -w @foundation/client`: 720 passed, 2 skipped, 0 failures.
- `npm run typecheck`: passed across all workspaces.
- `npm run plan:check`: passed.
- `npm run check:security -- --diff origin/main --tree-if-no-ref`: clean.
- `npm run check`: typechecking passed; the server suite had 1023 passed, 7 skipped and 3 failures in `local-vms.test.ts`. The first fails because the host lacks the free-memory reserve required to start even its stand-in VM; the following two depend on that start. The same failures occurred in the initial checks. No memory limits or other agents' processes were changed.
- The first full run also lacked the existing Slack-agent SDK in this worktree. Reusing the shared checkout's installed workspace dependencies resolved that: `npm test -w slack-agent` passed all 90 tests. Nothing was installed or downloaded.

Visual review: cards and status marks remain visible beneath both side edges; menu labels, channel title, header actions, message text and composer remain readable. The stronger header/composer backing keeps control silhouettes separate from the grid. Existing selected-row fills and hairline boundaries remain. No new animation or geometry was introduced. The house's “object leads” rule kept the grid visible; “one source for each thing” kept glass values in shared tokens.

Not checked: packaged desktop release, remote ChatForm service, arbitrary high-contrast imagery behind the panes, live meetings. The installed desktop app was read without interaction; all modified rendering was verified on the isolated browser surface. General full-suite VM failures remain outside this CSS change.

## Integration

Worktree: `/Users/torotron/.codex/worktrees/panel-glass/Foundation`, branch `codex/panel-glass`, based directly on fetched `origin/main` (`e28474c0`). The shared `webkit-raster-step` checkout and its uncommitted changes were left untouched. No live-call or server source files were edited. Public plan synchronization and pushing are paused at the user's request.
