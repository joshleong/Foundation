# The vault: passwords and keys in the clipboard

A wallet of cards in Foundation's clipboard and in the iPhone app: API keys, computers, phones, Supabase
projects, sign-ins and other secrets. It opens with a tune on nine marimba bars or with a passkey. It is
one encrypted file on the computer. No server has it, no grid shows it, and no agent or tool can read it.

- `crates/foundation-vault`: the engine (the file, the doors, the cards, the merge). No window, no network.
- `crates/foundation-vault-tauri`: the `vault` Tauri plugin over it: the system's own keeping of secrets,
  passkeys, copying, drives, and when it locks. The desktop shell (`apps/client/src-tauri/src/vault.rs`)
  and the iPhone shell (`apps/mobile/src-tauri/src/lib.rs`) differ only in its options.
- `packages/vault`: the page both show (`VaultRoom`), and a pretend vault for the design page, the
  simulator and the browser checks.

## The rules it keeps

1. **It is sealed at rest.** Everything in the file but its doors is one sealed box (XChaCha20-Poly1305
   under a random 256-bit key). The file is padded, so its size says little about what is in it.
2. **The page never holds a secret it wasn't asked to show.** The list of cards carries no secret value;
   Show asks for one line, Copy never brings the value to the page at all.
3. **Only the clipboard's own window has it.** `capabilities/vault.json` names that window alone. The main
   window draws other people's grids and pages, so there the Vault tab only opens the clipboard's window.
   On the phone only the app's own page has it, never a server's.
4. **It locks by itself**: untouched for five minutes (1, 5, 15 or 60), when the computer sleeps, and when
   it is locked. While it is open its window is kept out of screenshots and screen shares.
5. **A copy goes away.** What it copied is cleared after 45 seconds if it is still there, and on Windows is
   marked to stay out of the clipboard's history and its cloud.
6. **Nothing is logged**, and no error repeats what was typed.
7. **A shell without it shows nothing.** The Vault tab appears only when the shell says it has one
   (`capture_shell` → `vault`). Foundation Beta has none.

## The doors

The vault has one key, and each door holds that key sealed its own way.

| Door | Where it works | How |
| --- | --- | --- |
| Tune, 6 to 12 notes | this computer only | Argon2id (64 MiB, 3 passes) of the notes, mixed with a secret Windows (DPAPI) or Apple's keychain keeps for this person. The tune is not in the vault file, so a copied file can't be tried against tunes. |
| Passkey | Windows Hello here; a security key on any Windows computer | WebAuthn's PRF: the authenticator gives a secret only after its own check of the person. |
| Face ID or Touch ID | this iPhone | a secret in the keychain behind the device's own check. |
| Email | this computer only | half of a code, sent by the person to themself. The other half stays on the computer, so the email alone opens nothing. |
| Recovery key | anywhere | 160 random bits, on paper, shown once. |

Five wrong tunes are free; then each waits longer, up to an hour, and after fifteen the tune is off until
another door opens the vault. A try is counted on disk before it is made.

The first tune played on a computer becomes its tune, played twice. Every computer has its own.

**The email** opens as a ready draft in the computer's mail app, and the person sends it. Foundation has no
mail service of its own, and the address is only on this computer.

## The file, and two copies of it

`vault.fvault` is in the app's own data (`<app local data>/vault/`), beside what this computer keeps of its
own doors. Every card, removal and door carries when it was last changed and by which device. Bringing two
copies together takes the newer of each, keeps the last five versions of a line's secret, and never loses a
card one side had and the other did not. Doing it twice changes nothing. A write is a new file moved into
place.

## On a drive

**Drives and copies → Put it here** makes `Foundation Clipboard/` on a USB stick or an SSD, with the vault
and, on Windows, the app itself. Started there on another Windows computer it is the clipboard alone: no
main window, no server, no Send, a port of its own so that it can run beside an installed Foundation
(`src/carried.rs`). What it keeps stays in that folder. Only the other computer's own tune stays on that
computer.

While the drive is plugged into a computer whose vault is open, the two are kept the same. The iPhone has
no drives: **Save a copy** and **Take one in** move the same encrypted file by Files, AirDrop or Send.

## What it does not do

- A new recovery key ends the old one in every copy it syncs with. A copy that never syncs again still
  opens with the old one, as it holds what it held then. If a drive is lost along with its recovery key,
  change the passwords themselves.
- Captures made with the clipboard on a drive are ordinary files there. Only the vault is encrypted.
- The app on a drive is the Windows one.
- Someone who controls the computer while the vault is open can read what is open. No vault prevents that.

## Checks

`cargo test` in both crates; `npm test -w @foundation/vault`; `apps/client/test/vault-shell.test.ts` (who is
granted it); `apps/client/e2e/vault.spec.ts` (`#/design`, The vault). The tune in the design page is
`7 8 9 4 5 6`, and its cards are made up.
