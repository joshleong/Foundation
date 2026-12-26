/** The vault on a drive you carry, and on a phone: copies that are kept the same, each still sealed. */
import { useCallback, useEffect, useRef, useState } from "react";
import { saidOf, type Drive, type Merged, type VaultDoor, type VaultState } from "./door.ts";
import { DriveGlyph, SyncGlyph } from "./glyphs.tsx";

const words = (m: Merged) => {
  const n = (k: number, verb: string) => `${k} ${k === 1 ? "card" : "cards"} ${verb}`;
  return m.taken || m.given ? [m.taken && n(m.taken, "brought here"), m.given && n(m.given, "taken there")].filter(Boolean).join(", ") : "Both the same";
};
const size = (b: number) => (b >= 1e9 ? `${Math.round(b / 1e9)} GB free` : b > 0 ? `${Math.round(b / 1e6)} MB free` : "");

export function useDrives(door: VaultDoor, on: boolean): [Drive[], () => void] {
  const [drives, setDrives] = useState<Drive[]>([]);
  const look = useCallback(() => void door.drives().then(setDrives, () => {}), [door]);
  useEffect(() => {
    if (!on) return;
    look();
    return door.on((what) => what !== "locked" && look());
  }, [door, look, on]);
  return [drives, look];
}

/** bringing a vault that is on a drive, or in a file, to this device */
export function Join({ from, onJoin }: { from: string; onJoin: (code: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [says, setSays] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="v-join"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setSays(null);
        void onJoin(code).catch((err) => setSays(saidOf(err).says)).finally(() => setBusy(false));
      }}
    >
      <label className="v-field">
        <span>Recovery key of the vault on {from}</span>
        <input className="is-code" value={code} spellCheck={false} autoComplete="off" autoCapitalize="characters" placeholder="XXXX-XXXX-…" onChange={(e) => setCode(e.target.value)} />
      </label>
      {says && (
        <p className="v-bad" role="alert">
          {says}
        </p>
      )}
      <button type="submit" className="v-act" disabled={busy || !code.trim()}>
        Bring it here
      </button>
    </form>
  );
}

export function Drives({ door, state, device, onChanged, onError }: { door: VaultDoor; state: VaultState; device: string; onChanged: () => void; onError: (e: unknown) => void }) {
  const [drives, look] = useDrives(door, state.hasDrives);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Record<string, string>>({});
  const [other, setOther] = useState<{ file: Uint8Array; name: string } | null>(null);
  const [fileSaid, setFileSaid] = useState<string | null>(null);
  const picked = useRef<HTMLInputElement>(null);
  const run = (root: string, p: Promise<string>) => {
    setBusy(root);
    void p.then((s) => (setSaid((o) => ({ ...o, [root]: s })), look(), onChanged()), onError).finally(() => setBusy(null));
  };
  return (
    <div className="v-sheet">
      {state.hasDrives && (
        <>
          <p>
            Put the vault{state.appGoesAlong ? " and this clipboard" : ""} on a USB stick or SSD, and open it on another computer. It stays encrypted there. Whenever the drive is plugged in and the vault is open, the two are kept the same.
          </p>
          {drives.length === 0 && (
            <div className="v-none">
              <DriveGlyph size={22} />
              Plug in a USB stick or SSD.
            </div>
          )}
          {drives.map((d) => (
            <section key={d.root} className="v-way" data-drive={d.root}>
              <DriveGlyph size={18} />
              <div>
                <h3>
                  {d.name} <i>{d.root}</i>
                </h3>
                <p role="status">
                  {busy === d.root ? "Working…" : d.level?.says ? d.level.says : (said[d.root] ?? (d.vault === "ours" ? `Kept the same${d.app ? ", with the app" : ""}` : d.vault === "other" ? "Has a different vault on it." : d.vault === "damaged" ? "The vault on it is damaged. A new copy goes in its place, and the damaged one is kept beside it." : size(d.free)))}
                </p>
                {d.vault === "other" && <Join from={d.name} onJoin={(code) => door.driveJoin(d.root, code).then(() => (look(), onChanged()))} />}
              </div>
              {d.vault === "ours" ? (
                <div className="v-stack">
                  <button type="button" className="v-act" disabled={busy !== null} onClick={() => run(d.root, door.driveSync(d.root).then(words))}>
                    <SyncGlyph />
                    Sync
                  </button>
                  {state.appGoesAlong && (
                    <button type="button" className="v-act" disabled={busy !== null} onClick={() => run(d.root, door.drivePut(d.root, true).then(() => "The app on it is this version"))}>
                      {d.app ? "Update app" : "Add the app"}
                    </button>
                  )}
                </div>
              ) : (
                d.vault !== "other" && (
                  <button type="button" className="v-act" disabled={busy !== null} onClick={() => run(d.root, door.drivePut(d.root, state.appGoesAlong).then(() => "Ready. Eject it before you pull it out."))}>
                    Put it here
                  </button>
                )
              )}
            </section>
          ))}
          {state.appGoesAlong && <p className="v-quiet">On the other computer, open the folder Foundation Clipboard and start the app in it. Captures you make with it are kept on the drive and are not encrypted; only the vault is.</p>}
        </>
      )}

      <section className="v-way">
        <SyncGlyph size={18} />
        <div>
          <h3>As a file</h3>
          <p>{state.hasDrives ? "For an iPhone, or anywhere without a drive." : "Save the sealed vault to Files or send it to your computer, then bring that computer's file back here."} It is the same encrypted file.</p>
          {fileSaid && <p role="status">{fileSaid}</p>}
          {other && (
            <Join
              from={other.name}
              onJoin={async (code) => {
                await door.take(other.file, code);
                setOther(null);
                setFileSaid(`This ${device} now has that vault`);
                onChanged();
              }}
            />
          )}
        </div>
        <div className="v-stack">
          <button type="button" className="v-act" onClick={() => void door.export().then(saveFile).catch(onError)}>
            Save a copy
          </button>
          <button type="button" className="v-act" onClick={() => picked.current?.click()}>
            Take one in
          </button>
          <input
            ref={picked}
            type="file"
            hidden
            // iOS greys out a kind it doesn't know: any file may be picked, and the shell says if it isn't one
            aria-label="A vault's file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setFileSaid(null);
              setOther(null);
              void f.arrayBuffer().then(async (b) => {
                const file = new Uint8Array(b);
                try {
                  setFileSaid(words(await door.take(file)));
                  onChanged();
                } catch (err) {
                  if (saidOf(err).code === "different") setOther({ file, name: f.name });
                  else onError(err);
                }
              }, onError);
            }}
          />
        </div>
      </section>
    </div>
  );
}

const NAME = "vault.fvault";
async function saveFile(bytes: Uint8Array) {
  const file = new File([bytes as BlobPart], NAME, { type: "application/octet-stream" });
  // a phone hands a file on through its share sheet
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch((e) => {
      if ((e as Error).name !== "AbortError") throw e;
    });
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = NAME;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
