# Vision desktop and server access

## Vision in a section

Chromium opened the design specimens at `#/design/machines`, then followed the [Vision desktop guide](../../hosted-apps.md#vision-desktop) on a disposable grid. The Windows Vision Rust test executable served synthetic project and system summaries over its real loopback listener. The window picker used a canvas track. Switching to Projects ended that track.

| View | Day | Night |
| --- | --- | --- |
| Design specimens | [Day](design-day.png) | [Night](design-night.png) |
| Window picker control | [Day](window-day.png) | [Night](window-night.png) |
| Private system list | [Day](systems-day.png) | [Night](systems-night.png) |
| Model Library selection | [Day](cad-day.png) | [Night](cad-night.png) |

Before publishing, `card_outlets` returned no lists. After **Publish systems** and **Disconnect**, Code Mode read five components from the cooling loop. The private project and token stayed off the card. **Add CAD to grid** created a file card for the synthetic bracket at revision 2.

The [browser test](../../../apps/client/e2e/vision-native.spec.ts) runs with a simulated listener by default. For the native check set `E2E_VISION_TEST_BIN` to the test executable built by Vision's `cargo test --lib --no-run` in `apps/vision/src-tauri`. Use the same free `VISION_AGUI_PORT` for the test and Foundation. The test creates a temporary bearer. Set `E2E_VISION_DESIGN=1` and `E2E_VISION_SHOTS` to an output directory for the design captures.

For the optional CAD step set `E2E_VISION_SAMPLE=1`. Start the test server with `VISION_MODELFORM_DIR` pointing to a scratch Model Library with one design named **Test bracket** and an STL at revision 2. Its `files` directory must contain the STL named by its SHA-256 and extension. The [route tests](../../../apps/server/test/formtools-route.test.ts) also exercise retry and file verification.

The operating system window picker, packaged clients, Vision's native confirmation and keychain still need a hands-on check.

## Individual sign-in approvals

The [admin browser test](../../../apps/chatserver/tests/access-browser.mjs) used a local server, test Postgres database and development login. It approved a test address, reloaded, cancelled and then confirmed revocation, and checked that the page defers to server settings for a managed domain. It checked the page and confirmation at 260, 400 and 560 CSS pixels in both themes. Production Google sign-in was outside this run.

| View | Day | Night |
| --- | --- | --- |
| Approvals | [560 px](access-560-light.png) | [400 px](access-400-dark.png) |
| Revoke access | [400 px](revoke-400-light.png) | [260 px](revoke-260-dark.png) |
