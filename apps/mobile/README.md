# Foundation for the iPhone

A Tauri 2 app that connects to a Foundation server on your own network (your office computer, on the same Wi-Fi) and runs Foundation in its webview. It has three tabs.

- **Foundation**
  - **Connect.** Type the server's address, as its server panel shows it under On your network. **Check** asks the server what it is (`GET /api/server`) and shows its answer: name, version, whether it is open to its network, and whether it takes invitations. The phone keeps the addresses it has used, and nothing else.
  - **Sign in.** Paste the invitation link an admin made at the server's computer, or type your work email and the short code. **Open without an invitation** is for a phone that is already signed in.
  - Then the server's own page has the whole webview. A small bar on the left edge shows **Back to Connect**.
- **Send** (docs/send.md): photos, videos, files and the clipboard's words to your other devices, and what they send you. **Camera** and **Photos** are iOS's own pickers, opened by a press: the app never reads the photo library itself. Then press a device. **Receive** is this phone's switch: off, nothing on the phone listens; on, every incoming transfer asks first. What arrives is listed (a photo shown, with **Share…** to save it to Photos or send it on; words with **Copy**) and kept in the Files app under On My iPhone › Foundation › Received. Someone asking while Foundation's page has the webview brings the shell back on Send.
- **Code** is a place only. Code sessions answer only at the server's computer (CLAUDE.md, the network's invariants), so the phone cannot start or steer one.

## Which addresses it accepts

Only a server on your own network: a private LAN address (10/8, 172.16/12, 192.168/16, fc00::/7), a tailnet address (100.64/10, `*.ts.net`), a computer's own name (`OFFICE-PC`, `office-pc.local`). Loopback, link-local and public addresses are refused with a sentence. The rule is written twice, in `src/address.ts` (what a person types) and `src-tauri/src/address.rs` (what the webview opens), and both read `test/address-cases.json`. The native check also refuses a name that resolves to anything but a private address, and never follows a redirect.

A Foundation server today listens on its LAN addresses only, and takes an invitation only from a LAN peer (`apps/server/src/network.ts`: `lanAddresses`, `isPrivatePeer`). The phone accepts a tailnet address, but a server answers there only if its owner sets it up to (`FOUNDATION_HOSTS`, `FOUNDATION_HOST`), and an invitation from a tailnet peer (100.64/10) is refused by the server as it is.

## How sign-in works

1. The shell hands the address and the invitation to the native side (`open_foundation`). The native side checks both again and keeps the invitation in memory.
2. The webview navigates to the server's `/api/server`, a page of the server's own origin that draws nothing.
3. When that page has loaded, and only if its origin is the server the person chose, the native side runs `src-tauri/src/redeem.js` in it once. The script sends `POST /auth/invite` with `{ "code": … }` or `{ "email": …, "short": … }`, same-origin, without `bearer`.
4. The server answers with its `foundation_session` cookie: HttpOnly, SameSite=Lax, for the server's origin. The script then moves the page to `/`, and Foundation loads signed in.
5. If the server refuses, the page asks to go back, the native side stops that navigation and returns to the shell, and Sign in shows the server's own words.

The session lives in the webview's cookie store, under the server's origin. It is never in a URL, never in the shell's storage and never on the Rust side. The invitation is never in a URL either.

## What the native side may do

Three commands, for the app's own page only: `check_server` (one GET of `/api/server` at an accepted address), `open_foundation`, `take_return`; and Send's, from the `send` plugin (`crates/foundation-send-tauri`, granted as `send:default`). `capabilities/default.json` grants no core permission and names no remote origin, so a server's page can call nothing. There is no shell and no file access beyond Send's own folders (what was picked, while it is sent; what arrived).

Once Foundation has loaded signed in on the chosen server, and if Send is receiving, the native side runs `src-tauri/src/register.js` in that page once: it puts this phone on the team's list of devices (`POST /api/devices`), same-origin, with the person's own session. It carries this phone's Send identity and addresses and nothing else; the session stays in the webview.

## Look at it on this computer: the simulator

```bash
npm run sim -w @foundation/mobile
```

Open `http://localhost:15470`. The shell is drawn in a 393 x 852 frame with an iPhone's safe areas. It is a shape, not an emulator: there is no native side, so Check is a plain `fetch` (the server must list `http://localhost:15470` in `FOUNDATION_CORS_ORIGINS`), and no server's page opens.

The native side also runs as a desktop window. Sign-in was checked that way on Windows (WebView2):

```bash
npm run tauri -w @foundation/mobile -- dev
```

## Checks

```bash
npm test -w @foundation/mobile        # the address table, the invitation call, the server's answer
npm run typecheck -w @foundation/mobile
cargo test --manifest-path apps/mobile/src-tauri/Cargo.toml --lib
```

## Build for the iPhone

An iOS app is built and signed with Xcode, so this needs a Mac. Windows cannot do it.

`.github/workflows/mobile.yml` builds the app unsigned for the iOS simulator on a macOS runner and uploads the `.app`. It runs only when a person starts it:

```bash
gh workflow run mobile.yml --ref <branch>
```

### On a Mac, onto your own iPhone

Once, on the Mac:

1. Install Xcode and open it once. Install Node 22.16 or later and Rust, then:
   ```bash
   brew install cocoapods
   rustup target add aarch64-apple-ios aarch64-apple-ios-sim
   ```
2. In Xcode → Settings → Accounts, add your Apple ID and note its Team ID. A free Apple ID works, and the app then stops opening after 7 days.
3. Clone this repository, run `npm ci`, and in `apps/mobile`:
   ```bash
   export APPLE_DEVELOPMENT_TEAM=<your team id>
   npx tauri icon src-tauri/icons/icon.png
   npx tauri ios init
   ```

Once, on the iPhone: plug it into the Mac, tap Trust, and turn on Settings → Privacy & Security → Developer Mode.

Install: in `apps/mobile`, run `npx tauri ios dev --open`, pick the iPhone in Xcode and press Run. On first launch iOS asks for Local Network access: allow it. With a free Apple ID, trust your developer profile first (Settings → General → VPN & Device Management).

### TestFlight

Not set up. A person must supply these, as repository secrets or on their Mac, and none of them is ever committed:

| What | Where it comes from |
|---|---|
| Apple Developer Program membership and its Team ID | developer.apple.com → Account → Membership details |
| An App ID for `co.formindustries.foundation.mobile` | developer.apple.com → Identifiers |
| A distribution certificate and an App Store provisioning profile for that App ID, or an App Store Connect API key (key ID, issuer ID, the `.p8` file) | developer.apple.com → Certificates, Identifiers & Profiles; App Store Connect → Users and Access → Integrations |
| The app's record in App Store Connect | App Store Connect → Apps → New App |

With those, `npx tauri ios build --export-method app-store-connect` makes the `.ipa`, and `xcrun altool --upload-app` sends it.

## Not proven yet

- A signed build and a real iPhone. On 2026-12-24 `mobile.yml` ran for the first time and passed on GitHub's macOS runner (run 51692560940, commit 52b8fa13): the shell's and native side's checks, Send's engine tests on macOS, `tauri ios init` and an unsigned build for the iOS simulator, uploaded as `foundation-ios-simulator`. Nothing has been signed or put on a phone.
- A real phone: safe areas, the keyboard, rubber-band scrolling and App Transport Security (`src-tauri/Info.ios.plist` allows plain http on the local network and under `ts.net` only).
- An invitation redeemed from a second device. On Windows the app's desktop window redeemed a real invitation at this computer's own LAN address.
- Send on an iPhone: the camera and photo pickers, the share sheet's Save Image, the Files app's folder, and a transfer to and from a computer on the same Wi-Fi. Without Apple's multicast networking entitlement the phone finds devices by scanning its network, at addresses it has met, and by a typed address; with it, set `multicast: true` in `src-tauri/src/lib.rs`. The phone receives only while the app is open. On Linux the shell's Send tab, run as a desktop window, sent and received photos and words with Foundation's desktop app (docs/evidence/2026-12-24_send/).
- Foundation's page on a phone. The page takes any Tauri webview for the desktop app (`"__TAURI_INTERNALS__" in window`), so it draws the desktop's window buttons here; that test is in `apps/client`.

## Layout

- `src/`: the shell. `address.ts`, `server.ts`, `invitation.ts`, `servers.ts` are pure and tested; `native.ts` is the door to the native side; `App.tsx` and `shell.css` are the screens, on `@foundation/ui` tokens; `sim/` is the simulator's frame.
- `src-tauri/`: `lib.rs` (the three commands, Send's plugin and the hooks on every page), `address.rs`, `redeem.js` (sign-in, run in the server's page), `register.js` (this phone on the team's list, run in the server's page), `frame.js` (safe areas, keyboard, no rubber-band, the way back).
- `src/Send.tsx`, `src/send.ts`: the Send tab and its line to the plugin; the device shapes are the desktop's (`apps/client/src/send/model.ts`).
