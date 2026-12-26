/** The ways into the vault, each with what it is worth: this computer's tune, passkeys, the recovery key, the email. */
import { useState } from "react";
import { Sure, when } from "./bits.tsx";
import { saidOf, type VaultDoor, type VaultState } from "./door.ts";
import { FaceGlyph, MailGlyph, NoteGlyph, PaperGlyph, PasskeyGlyph, TimeGlyph, TrashGlyph } from "./glyphs.tsx";

export function Ways({ door, state, device, address, onTune, onKey, onChanged, onError }: { door: VaultDoor; state: VaultState; /** "computer" or "phone" */ device: string; address: string; onTune: () => void; onKey: (code: string) => void; onChanged: () => void; onError: (e: unknown) => void }) {
  const { ways } = state;
  const [busy, setBusy] = useState(false);
  const run = (p: Promise<unknown>) => {
    setBusy(true);
    void p.then(onChanged, onError).finally(() => setBusy(false));
  };
  return (
    <div className="v-sheet">
      <section className="v-way">
        <NoteGlyph size={18} />
        <div>
          <h3>Tune</h3>
          <p>{!ways.canHaveTune ? `This ${device} has no safe place to keep a tune's secret, so it can't have one.` : ways.tune ? `${ways.tune} notes, on this ${device} only. Fifteen wrong ones in a row turn it off.` : `Not set on this ${device}.`}</p>
        </div>
        {ways.canHaveTune && (
          <button type="button" className="v-act" onClick={onTune}>
            {ways.tune ? "Change" : "Set"}
          </button>
        )}
      </section>

      {state.canFace && (
        <section className="v-way">
          <FaceGlyph size={18} />
          <div>
            <h3>Face ID or Touch ID</h3>
            <p>{ways.face ? "Opens the vault here. Adding a new face or finger turns it off." : "Not set on this phone."}</p>
          </div>
          <button type="button" className="v-act" disabled={busy} onClick={() => run(door.faceSet(!ways.face))}>
            {ways.face ? "Turn off" : "Turn on"}
          </button>
        </section>
      )}

      {(state.canPasskey || state.passkeys.length > 0) && (
        <section className="v-way">
          <PasskeyGlyph size={18} />
          <div>
            <h3>Passkeys</h3>
            <p>Windows Hello opens the vault on this computer. A security key opens it on any Windows computer you plug it into.</p>
            {state.passkeys.map((p) => (
              <div key={p.id} className="v-way-row">
                <span>
                  {p.name} <i>{when(p.at)}</i>
                </span>
                <Sure label="Remove" sure="Remove it?" glyph={<TrashGlyph size={14} />} onSure={() => run(door.passkeyRemove(p.id))} />
              </div>
            ))}
          </div>
          {state.canPasskey && (
            <button type="button" className="v-act" disabled={busy} data-tip="Windows asks twice: once to make it, once to try it" onClick={() => run(door.passkeyAdd(state.passkeys.length ? `Passkey ${state.passkeys.length + 1}` : "Passkey"))}>
              Add
            </button>
          )}
        </section>
      )}

      <Mail door={door} state={state} device={device} address={address} onChanged={onChanged} onError={onError} />

      <section className="v-way">
        <PaperGlyph size={18} />
        <div>
          <h3>Recovery key</h3>
          <p>The one on paper. A new one ends the old one here and on each drive once it syncs; an old copy of the file that never syncs still opens with the old key.</p>
        </div>
        <Sure label="Make a new one" sure="End the old one?" glyph={null} onSure={() => void door.recoveryNew().then(onKey, onError)} />
      </section>

      <section className="v-way">
        <TimeGlyph size={18} />
        <div>
          <h3>Lock by itself</h3>
          <p>After this long untouched, and whenever the {device} locks or sleeps.</p>
        </div>
        <select className="v-select" aria-label="Lock after" value={state.lockAfter} onChange={(e) => run(door.lockAfter(Number(e.target.value)))}>
          {[1, 5, 15, 60].map((m) => (
            <option key={m} value={m}>
              {m === 60 ? "1 hour" : `${m} min`}
            </option>
          ))}
        </select>
      </section>
    </div>
  );
}

function Mail({ door, state, device, address, onChanged, onError }: { door: VaultDoor; state: VaultState; device: string; address: string; onChanged: () => void; onError: (e: unknown) => void }) {
  const { ways } = state;
  const [to, setTo] = useState(ways.mail ?? address);
  const [words, setWords] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [says, setSays] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  if (!ways.canHaveTune) return null;
  const setting = making || (ways.mail !== null && !ways.mailArrived);
  return (
    <section className="v-way">
      <MailGlyph size={18} />
      <div>
        <h3>Reset by email</h3>
        <p>
          {ways.mail && ways.mailArrived && !making
            ? `On, to ${ways.mail}. The code in that email opens the vault on this ${device} if you forget the tune.`
            : `An email to yourself with a reset code. The code works only on this ${device}, so the email alone opens nothing.`}
        </p>
        {setting && (
          <>
            <form
              className="v-field-row"
              onSubmit={(e) => {
                e.preventDefault();
                setSays(null);
                void door.mailMake(to).then((w) => (setWords(w), onChanged()), (err) => setSays(saidOf(err).says));
              }}
            >
              <input type="email" aria-label="Your email address" placeholder="you@work.com" value={to} onChange={(e) => setTo(e.target.value)} />
              <button type="submit" className="v-act" disabled={!to.trim()}>
                {ways.mail ? "New code" : "Write the email"}
              </button>
            </form>
            {words && (
              <p className="v-quiet">
                Your mail app has it ready: press Send there. No mail app here?{" "}
                <button type="button" className="v-link" onClick={() => void navigator.clipboard.writeText(words).catch(onError)}>
                  Copy the email
                </button>{" "}
                and send it to yourself.
              </p>
            )}
            {ways.mail && (
              <form
                className="v-field-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSays(null);
                  void door.mailOpen(code).then(
                    () => {
                      setMaking(false);
                      setCode("");
                      onChanged();
                    },
                    (err) => setSays(saidOf(err).says),
                  );
                }}
              >
                <input className="is-code" aria-label="The code from the email" placeholder="Code from the email" value={code} spellCheck={false} autoComplete="off" onChange={(e) => setCode(e.target.value)} />
                <button type="submit" className="v-act" disabled={!code.trim()}>
                  Check it
                </button>
              </form>
            )}
            {ways.mail && !ways.mailArrived && <p className="v-quiet">Not on yet: it is once the code has come back from your inbox.</p>}
            {says && (
              <p className="v-bad" role="alert">
                {says}
              </p>
            )}
          </>
        )}
      </div>
      {!setting ? (
        ways.mail ? (
          <div className="v-stack">
            <button type="button" className="v-act" onClick={() => setMaking(true)}>
              Change
            </button>
            <Sure label="Turn off" sure="Turn it off?" glyph={null} onSure={() => void door.mailForget().then(onChanged, onError)} />
          </div>
        ) : (
          <button type="button" className="v-act" onClick={() => setMaking(true)}>
            Set up
          </button>
        )
      ) : (
        <button type="button" className="v-act" onClick={() => (setMaking(false), setSays(null), ways.mail && !ways.mailArrived && void door.mailForget().then(onChanged, onError))}>
          Cancel
        </button>
      )}
    </section>
  );
}
