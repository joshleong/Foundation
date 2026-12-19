# Huddle invitation pills

The [earlier lineup](../2026-12-17_section-huddle/huddle-day.png) left labels underneath each portrait. Now the invitation pill holds both the name and the plus. A check replaces the plus after sending. The silhouettes end at the meeting bar.

| Card paper | Preview |
| --- | --- |
| Grey follows the room | [White by day](white.png) · [Graphite at night](graphite.png) |
| Deep blue | [Day](deep-blue.png) · [Night](blue-night.png) |
| Yellow | [Day](yellow.png) |

The [Grid lobby](lobby.png) uses the same suggestion list as before. [Find by name](find.png) can reach someone beyond the preview. [Show all](all-night.png) opens the full lineup. The [first three suggestions](narrow.png) and [next three](narrow-next.png) share a single row and leave room for the controls at 260 px.

## Browser checks

- Checked the design gallery at 260, 400, 560 and 1100 px in day and night, including a taller 560 × 620 card. The name and plus share one target. The crop reaches the top edge of the meeting bar.
- Verified the device’s three card paper choices, search, clear, Escape, keyboard invitations, paging, mic and camera access, muted agent start and shared Council availability.
- Used a scratch Grid with sample accounts and stand-ins. The colors are local to the device. The packaged desktop app was not exercised.

## Verification limits

The eight targeted browser checks passed. After adding the tall layout, the gallery check passed in an isolated browser run with the tooltip and invitation measured in one frame. Typechecking, the client tests and the separate security scan passed. The full repository check failed on browser shutdown and a script deadline. Under heavy load the initial run and a focused retry also missed the event-loop and T3 timing targets.
