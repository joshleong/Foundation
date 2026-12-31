# ChatForm on Windows and the new shoulder poses

December 30, 2026 · Foundation · Chromium on Windows with local scratch accounts

## Visual checks

- **Gather.png** and **ChatForm-Wave.gif** show the sign-in group. The browser rendered the greeting at 30 frames per second. Both hands stayed inside the group throughout the capture. The GIF shows the same motion at a lower frame rate.
- **Shoulders.png** shows a full, resting and low wave side by side on the design page. **Welcome.png** is a camera-off call tile. The upper arm and shoulder are a single sculpt. The forearm turns at the elbow and the palm follows from the wrist. Only the projected light map ships to clients. It is shared across poses and team colours.
- **01–08** cover signing in, choosing a portrait, inspecting a note, choosing an agent, using the phone layout, switching themes and opening the original card in Foundation. **09–11** show the group, the invitation row and a sample call. The captions and recording indicator are design examples.
- **12–13** are huddle cards on scratch grids, including the angled people along the bottom edge of a tall card. Short rows and tall rings were exercised in day and night with reduced motion checked separately.

## Windows checks

The production client build ran against a temporary Foundation server. The Windows browser scenario uses a stand-in for the window commands and events. Two real pages tested sign-in, room routing, search, settings, a private note preview and a return to the original in the already-open grid. No real invitation, Google sign-in, bridge send or paid model run took place.

The native check and eight focused Rust tests passed. They include setting, reading back and clearing the ChatForm taskbar identity, relaunch command, display name and icon on a hidden Win32 window. The compiled resource table contains the Foundation icon first and the seven ChatForm icon sizes second. The WiX fragment compiled and linked against the Tauri template with a placeholder executable. MSI table checks covered the opt-in feature and shortcut properties. Windows Installer service validation was unavailable. The NSIS template and hook checks passed, but Windows reported an illegal system DLL relocation when starting the NSIS compiler.

## Still to check on a packaged build

- On each installer, try a clean install with the option off, then one with it on. Confirm the Foundation icon stays intact and the selected Start menu and desktop links open ChatForm.
- Open and pin the ChatForm taskbar entry. Close both windows, launch from the pin and check the same chat opens without bringing the main window forward. Open an item on its grid and return to the conversation.
- Verify passive upgrade, a user-removed link, then uninstall. No installer ran and no user pin or shortcut was changed during these checks.
