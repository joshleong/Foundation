# Find a member and call them from a section

December 17, 2026 · #330 and #377 · shared Grids

## The mismatch

A shared Grid checks names across sections. The bottom-right Council only looked at the whole-Grid list. A member could appear in the Huddle, disappear from that Council and still reserve a name. Separately, a stopped desktop model prevented a valid member from joining. The shared server also rejected a seat from a different section on the same Grid.

## What changed

- The shared Grid Council includes section members. [Day](council-day.png) and [night](council-night.png) show the four Grid seats and Cedar from Design review. The [panel](roster-day.png) retains the home of each member. Select a figure or name to open the original profile.
- The [old form](before-add-400-light.png) gave the name the same weight as any setting. The [new form](named-dark.png) previews a name and portrait, identifies where the member will live and illustrates the four roles. Entering [an existing name](existing-light.png) exposes their profile without submitting. The provider mark identifies the seat. This action never connects a paid account.
- [Before](before-suggest-560-light.png) and [after](suggest-560-light.png). The invitation targets share one stage. A name sits below each figure. A person’s plus sends one ChatForm invitation. An agent’s plus starts muted with the camera off. [Night](detail-dark.png) shows an example public read action, a sent invitation and a live offset. Activity uses a verified seat ID and a small vocabulary of public actions. The client never displays agent prompts or private reasoning.
- UTC sharing starts off. [Two clients](presence.png) checked that time offsets can be added, withdrawn and cleared on sign-out. They live in Grid presence only. The display never guesses a city.

## Checks

The images use synthetic accounts, Grid content and characters. No customer calls or personal data are included.

| Task | Evidence | Result |
| --- | --- | --- |
| Find a section member from the bottom right | [Day](roster-day.png) · [Night](roster-night.png) | Two Chromium clients with a disposable Rust server and Postgres saw the same roles, additions and removal across reloads. |
| Name a member and choose a role | [260](webkit-add-260-dark.png) · [400](add-400-light.png) · [560](add-560-dark.png) | Checked in both themes on the design page. Duplicate name comparison ignores case and extra spaces. Keyboard selection, Enter to submit and View existing member checked. |
| Invite without covering the toolbar | [260](webkit-suggest-260-dark.png) · [400](suggest-400-light.png) · [560](webkit-suggest-560-light.png) · [1100](suggest-1100-dark.png) | Chromium and WebKit fit all six targets at each size. Compact height drops secondary visual details. Motion follows reduced-motion preference. |
| Call a member from a different section | `meeting-visitor.spec.ts` and `grids/council_call.rs` | The browser uses a real synced document with simulated model and signaling. Rust with Postgres independently checks the seat, archived sections, stale names and destination of the card. |
| Recover local speech | `meeting-hearing.spec.ts` and `media-devices.test.ts` | Synthetic microphone and speech responses check mute, unmute and transcription choices. The installed local Qwen, Kokoro and Whisper probes returned successfully. Both desktop child processes exited on stdin close. |
| Move around a busy Grid | `meeting-frames.spec.ts` | The first run under load missed the 34 ms p95 target. The repeat on the production build passed at 33.4 ms with cameras, 33.4 ms with screen sharing, 16.8 ms on wheel and 16.8 ms on drag. Audio continued away from the card and the same screen track returned. |

All eight production-build Playwright tests passed across `huddle-lobby`, `meeting-activity`, `meeting-visitor`, `shared-council-visibility`, `meeting-frames` and `meeting-hearing`. Five Rust Council tests used a disposable database. The Windows shell passed nine tests and the local model suite passed ten.

**Local speech round trip.** Kokoro spoke “Hey Mira, when is our next design review?” into a test buffer, resampled to 16 kHz. Whisper recovered that line verbatim. The small language model originally answered with the topic. A scheduling question now reads a short matching source statement or flags missing and conflicting times. On the repeat, Kokoro spoke “The notes say, ‘Design review: Thursday morning.’” This check used synthetic section notes, no microphone and no actual calendar.

A Council belongs to its Grid. Calling someone in a different section does not copy them or the contents of their home section. A cross-Grid directory would require a separate visibility and permission model.

### Desktop follow-up

On Windows 0.3.199, a shared Grid showed the posted members and opened the existing profile on a duplicate name. Quick Add started a muted Huddle with the selected member and the camera off. The device timeline kept the greeting, a typed question and a reply. Playback advanced and seeking to both transcript lines worked. That session also exposed two issues.

| Check | Before | After |
| --- | --- | --- |
| Start speech just after the chat model | A refused first connection left transcription off. | The browser test in `meeting-visitor.spec.ts` refuses that connection, then accepts the retry. The agent displays “Unmute to talk”. Choosing Off still works. |
| Ask “What notes are in this section?” | The model talked about the subject of a note. | `council-context.test.ts` counts four sample cards under two names, then picks up removal and renaming. The response excludes linked pages and comments. `meeting-hearing.spec.ts` verifies that a spoken request lists two identically named cards without a generation request. |

The three production browser tests in `meeting-visitor`, `meeting-hearing` and `shared-council-visibility` passed. The speech test uses a synthetic microphone and stand-ins for local transcription and call signaling. No live Grid content or recordings are included here.

In a separate offline test the installed Kokoro model synthesized “Hey Mira, what notes are in this section?” Whisper recognized the sentence exactly. The shared seat matcher picked Mira. The lookup found four sample notes. Kokoro produced 6.2 seconds of audio, which Whisper transcribed as “I see four notes in this section. Two named Design Review and two named Pump Tests.” The audio stayed in memory.
