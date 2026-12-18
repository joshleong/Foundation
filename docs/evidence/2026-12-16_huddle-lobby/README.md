# Huddle lobby · December 16

Before joining, the question is who to invite. The old setup stretched switches across the room and showed only initials. The new setup gives the room to people and keeps access and device controls beside the join button. The check stays beside the same name after an invitation.

| View | Day | Night |
| --- | --- | --- |
| Previous layout | [Day](before-light.png) | [Night](before-dark.png) |
| 260 × 360 | [Day](setup-260-light.png) | [Night](setup-260-dark.png) |
| 400 × 420 | [Day](setup-400-light.png) | [Night](setup-400-dark.png) |
| 560 × 420 | [Day](setup-560-light.png) | [Night](setup-560-dark.png) |
| 1100 × 650 | [Day](setup-1100-light.png) | [Night](setup-1100-dark.png) |
| 560 at half scale | [Day](half-560-light.png) | [Night](half-560-dark.png) |
| Permissions | [260](permissions-260-light.png) · [400](permissions-400-light.png) · [560](permissions-560-light.png) | [260](permissions-260-dark.png) · [400](permissions-400-dark.png) · [560](permissions-560-dark.png) |
| Devices | [260](devices-260-light.png) · [400](devices-400-light.png) · [560](devices-560-light.png) | [260](devices-260-dark.png) · [400](devices-400-dark.png) · [560](devices-560-dark.png) |

The images above use synthetic contacts on `/?rafshim#/design/chat`. Start is disabled in the specimen. Chromium and WebKit on Windows showed zero horizontal or vertical overflow in the lobby and dock at all four sizes in both themes. The narrowest bar uses two lines to keep the controls reachable.

The [Council and helpers](council.png) use Foundation’s starter characters. Compare their outlines with the fallback faces in the design specimen. The larger card holds the portrait, name and reason on one surface and lifts on hover. Reduced motion keeps the highlight without moving the card. The lobby creates no video or canvas for these suggestions. To check roster stills, set `E2E_STARTER` to the absolute path of `apps/server/starter/characters` and run `huddle-lobby.spec.ts` and `meeting-work.spec.ts` together.

The [blocked camera](blocked-2x.png) and [invited person](invited-2x.png) are 2× views from the running Grid on an isolated server. The test simulates a denied camera permission. It checks that the guest gets exactly one message linking back to the Huddle and that media stays closed. Run `npm run e2e -w @foundation/client -- huddle-lobby.spec.ts section-meeting.spec.ts` with fresh capture paths in `LOBBY_SHOTS` and `MEETING_SHOTS`.

The design review moved the access sheet above its shield, shortened the reason for earlier Grid activity and clarified when transcription is off. Subjective review scores for hierarchy and clarity rose from 5/10 and 6/10 to 9/10 and 8/10. The smallest cards rely on the tooltip to explain a suggestion. A physical Mac was not used.
