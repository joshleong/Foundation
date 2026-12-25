# The server selector as a map (2026-12-23)

Taken in Chromium at 1280 × 860, by day and by night, on a scratch server with its own data. *Studio*, *Rack* and *Example Team* are made up: a stand-in answers for each, and nothing here reached a real server.

| Picture | What it shows |
|---|---|
| `01_side-menu-*` | The selector open in the side menu, above Settings. |
| `02_list-*` | The list: where each server is from here, whether it answers, and its grids as far as this person may see them. |
| `03_one-server-*` | One step behind a name: the way to it, its grids, and Use. |
| `04_cant-reach-*` | A server that doesn't answer: where the way is broken, what to check, and what to try. |
| `05_signed-out` | Before sign-in, opened from the sign-in page’s Server line (that page is always in day colours). |
| `06_this-computer-*` | This computer's own page; sharing, how it runs and its details are folded. |

`apps/client/e2e/servers.spec.ts` checks what each row says, that a session goes only to the server it belongs to, that every control is whole at 220, 272 and 420 px, that Esc and the focus go back a step, and a real switch: a server added by address and name, used, signed in to by invitation, its grids seen, and back. The states only the desktop app has (starting, stopping, a failed start, older code) are on `#/design` → Server switch, made up.
