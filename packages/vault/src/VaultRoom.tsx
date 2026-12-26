/**
 * The vault, whole: making it, opening it, and what is in it. It is told nothing until it is open, and
 * forgets every card the moment it locks.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { CopyButton, KeyOnce } from "./bits.tsx";
import { CardEditor, PickLook } from "./CardEditor.tsx";
import { CardLines } from "./CardLines.tsx";
import { saidOf, type Kind, type VaultCard, type VaultDoor, type VaultState } from "./door.ts";
import { Drives, Join, useDrives } from "./Drives.tsx";
import { BackGlyph, DriveGlyph, FaceGlyph, LockGlyph, MailGlyph, PaperGlyph, PasskeyGlyph, PlusGlyph, WaysGlyph } from "./glyphs.tsx";
import { KIND_NAMES, lookOf } from "./looks.tsx";
import { TUNE_MIN, TuneLock, type Verdict } from "./TuneLock.tsx";
import { Wallet } from "./Wallet.tsx";
import { Ways } from "./Ways.tsx";

type At = { on: "cards" } | { on: "pick" } | { on: "edit"; card: VaultCard | null; look: string } | { on: "ways" } | { on: "drives" } | { on: "tune" };
const TITLES: Record<"pick" | "ways" | "drives" | "tune", string> = { pick: "Add a card", ways: "Ways in", drives: "Drives and copies", tune: "A new tune" };

export function VaultRoom({ door, device = "computer", address = "" }: { door: VaultDoor; device?: "computer" | "phone"; /** the signed-in person's, to start from */ address?: string }) {
  const [state, setState] = useState<VaultState | null>(null);
  const [cards, setCards] = useState<VaultCard[]>([]);
  const [at, setAt] = useState<At>({ on: "cards" });
  const [open, setOpen] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [find, setFind] = useState("");
  const [once, setOnce] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const forget = useCallback(() => {
    setCards([]);
    setOpen(null);
    setAt({ on: "cards" });
    setFind("");
    setOnce(null);
  }, []);
  const look = useCallback(async () => {
    try {
      const s = await door.state();
      if (s.is === "open") setCards(await door.cards());
      else forget();
      setState(s);
    } catch (e) {
      // locked between the two asks: the event for it is on its way
      if (saidOf(e).code !== "locked") setError(saidOf(e).says);
    }
  }, [door, forget]);
  const fail = useCallback(
    (e: unknown) => {
      const said = saidOf(e);
      if (said.code === "locked") return void look();
      // closing a dialog is an answer, not a failure
      if (said.code !== "closed") setError(said.says);
    },
    [look],
  );

  useEffect(() => {
    void look();
    return door.on((what) => {
      if (what === "locked") forget();
      void look();
    });
  }, [door, forget, look]);
  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 8000);
    return () => window.clearTimeout(t);
  }, [error]);

  // someone is there: told at most every ten seconds
  const told = useRef(0);
  const here = () => {
    if (state?.is !== "open" || Date.now() - told.current < 10_000) return;
    told.current = Date.now();
    void door.touch().catch(() => {});
  };

  if (!state)
    return (
      <div className="v" aria-busy={!error}>
        {error && <p className="v-bad">{error}</p>}
      </div>
    );

  const said = error && (
    <p className="v-error" role="alert">
      {error}
    </p>
  );

  if (state.is === "none") return <div className="v">{said}<Begin door={door} state={state} device={device} onMade={(code) => (setOnce(code), void look())} onOpen={() => void look()} onError={fail} /></div>;
  if (state.is === "locked") return <div className="v">{said}<Locked door={door} state={state} device={device} onOpen={(lost) => (setAt({ on: lost ? "tune" : "cards" }), void look())} /></div>;
  if (once) return <div className="v" onPointerDown={here}>{said}<KeyOnce code={once} onCancel={state.recovery && state.ways.canHaveTune ? () => setOnce(null) : undefined} onDone={() => void door.recoveryKeep().then(() => (setOnce(null), look()), fail)} /></div>;

  const kinds = (Object.keys(KIND_NAMES) as Kind[]).filter((k) => cards.some((c) => c.kind === k));
  const asked = find.trim().toLowerCase();
  const shown = cards.filter((c) => (!kind || c.kind === kind) && (!asked || `${c.title} ${lookOf(c.look, c.kind).name} ${c.fields.map((f) => f.value ?? "").join(" ")}`.toLowerCase().includes(asked)));
  const card = cards.find((c) => c.id === open);
  const home = () => setAt({ on: "cards" });

  return (
    <div className="v" onPointerDown={here} onKeyDown={here}>
      <header className="v-head">
        {at.on === "cards" ? (
          <>
            <button type="button" className="v-act" onClick={() => setAt({ on: "pick" })}>
              <PlusGlyph />
              Add a card
            </button>
            <span className="v-gap" />
            <button type="button" className="v-round" aria-label="Drives and copies" data-tip="Drives and copies" onClick={() => setAt({ on: "drives" })}>
              <DriveGlyph />
            </button>
            <button type="button" className="v-round" aria-label="Ways in" data-tip="Ways in" onClick={() => setAt({ on: "ways" })}>
              <WaysGlyph />
            </button>
            <button type="button" className="v-round" aria-label="Lock the vault" data-tip="Lock the vault" onClick={() => (forget(), void door.lock().then(look, fail))}>
              <LockGlyph />
            </button>
          </>
        ) : (
          <>
            <button type="button" className="v-round" aria-label="Back to the cards" onClick={() => (at.on === "edit" && !at.card ? setAt({ on: "pick" }) : home())}>
              <BackGlyph />
            </button>
            <h2>{at.on === "edit" ? (at.card ? `Edit ${at.card.title}` : lookOf(at.look, "secret").name) : TITLES[at.on]}</h2>
          </>
        )}
      </header>
      {said}
      {/* it locked before the first one was written down */}
      {!state.recovery && at.on === "cards" && (
        <div className="v-owed">
          <p>This vault has no recovery key yet.</p>
          <button type="button" className="v-act" onClick={() => void door.recoveryNew().then(setOnce, fail)}>
            <PaperGlyph />
            Make one
          </button>
        </div>
      )}
      {at.on === "pick" ? (
        <div className="v-scroll">
          <PickLook onPick={(l) => setAt({ on: "edit", card: null, look: l })} />
        </div>
      ) : at.on === "edit" ? (
        <div className="v-scroll">
          <CardEditor
            key={at.card?.id ?? at.look}
            card={at.card}
            look={at.look}
            door={door}
            onCancel={home}
            onError={fail}
            onSaved={(id) => {
              setKind(null);
              setFind("");
              setOpen(at.card ? id : null);
              home();
              void look();
            }}
          />
        </div>
      ) : at.on === "ways" ? (
        <div className="v-scroll">
          <Ways door={door} state={state} device={device} address={address} onTune={() => setAt({ on: "tune" })} onKey={(c) => setOnce(c)} onChanged={() => void look()} onError={fail} />
        </div>
      ) : at.on === "drives" ? (
        <div className="v-scroll">
          <Drives door={door} state={state} device={device} onChanged={() => void look()} onError={fail} />
        </div>
      ) : at.on === "tune" ? (
        <NewTune
          device={device}
          onSkip={home}
          onTune={async (tune) => {
            await door.tuneSet(tune);
            window.setTimeout(() => (home(), void look()), 700);
          }}
          onError={fail}
        />
      ) : cards.length === 0 ? (
        <div className="v-scroll">
          <p className="v-lead">Nothing in it yet. Start with one of these.</p>
          <PickLook onPick={(l) => setAt({ on: "edit", card: null, look: l })} />
        </div>
      ) : (
        <>
          {!card && (kinds.length > 1 || cards.length > 8) && (
            <div className="v-kinds" role="group" aria-label="Which cards">
              {kinds.length > 1 &&
                [null, ...kinds].map((k) => (
                  <button key={k ?? "all"} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                    {k ? KIND_NAMES[k] : "All"}
                  </button>
                ))}
              {cards.length > 8 && <input type="search" className="v-find" aria-label="Find a card" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />}
            </div>
          )}
          {shown.length === 0 ? (
            <p className="v-lead">No card matches.</p>
          ) : (
            <Wallet
              cards={shown}
              open={open}
              onOpen={setOpen}
              action={(c) => {
                const i = c.fields.findIndex((f) => f.secret && f.set);
                return i < 0 ? null : <CopyButton label={`Copy ${c.fields[i].label}`} onCopy={() => door.copy(c.id, i)} onError={fail} />;
              }}
            >
              {card && <CardLines card={card} front={cards[0]?.id === card.id} door={door} onEdit={() => setAt({ on: "edit", card, look: card.look })} onChanged={() => void look()} onRemoved={() => (setOpen(null), void look())} onError={fail} />}
            </Wallet>
          )}
        </>
      )}
    </div>
  );
}

/** a tune played twice: the first is the one, the second makes sure it was meant */
function NewTune({ device, onTune, onSkip, onError }: { device: string; onTune: (tune: number[]) => Promise<void>; onSkip?: () => void; onError: (e: unknown) => void }) {
  const [first, setFirst] = useState<number[] | null>(null);
  const [now, setNow] = useState<number[]>([]);
  const [missed, setMissed] = useState(false);
  const again = useCallback(
    async (tune: number[]): Promise<Verdict> => {
      if (tune.join() !== first?.join()) {
        setMissed(true);
        window.setTimeout(() => setFirst(null), 700);
        return "wrong";
      }
      try {
        await onTune(tune);
        return "open";
      } catch (e) {
        onError(e);
        return "wrong";
      }
    },
    [first, onError, onTune],
  );
  return (
    <div className="v-lock">
      <p className="v-lead" role="status">
        {first ? "Once more, the same tune." : missed ? "That was a different tune. Play a new one." : `Play a tune of ${TUNE_MIN} to 12 notes. It opens the vault on this ${device}.`}
      </p>
      <TuneLock key={first ? "again" : "first"} notes={first?.length ?? null} dots={first?.length ?? TUNE_MIN} onTune={again} onNote={setNow} />
      <div className="v-lock-foot">
        {!first && (
          <button type="button" className="v-main" disabled={now.length < TUNE_MIN} onClick={() => (setMissed(false), setFirst(now))}>
            {now.length < TUNE_MIN ? `${TUNE_MIN - now.length} more` : "Keep this tune"}
          </button>
        )}
        {first && (
          <button type="button" className="v-act" onClick={() => setFirst(null)}>
            Start over
          </button>
        )}
        {onSkip && !first && (
          <button type="button" className="v-act" onClick={onSkip}>
            Not now
          </button>
        )}
      </div>
    </div>
  );
}

function Begin({ door, state, device, onMade, onOpen, onError }: { door: VaultDoor; state: VaultState; device: string; onMade: (code: string) => void; onOpen: () => void; onError: (e: unknown) => void }) {
  const [drives] = useDrives(door, state.hasDrives);
  const brought = drives.find((d) => d.vault === "other");
  const make = useCallback(
    async (tune: number[] | null) => {
      const code = await door.create(tune);
      window.setTimeout(() => onMade(code), tune ? 700 : 0);
    },
    [door, onMade],
  );
  return (
    <div className="v-scroll">
      {state.ways.canHaveTune ? (
        <NewTune device={device} onTune={make} onError={onError} />
      ) : (
        <div className="v-lock">
          <p className="v-lead">Passwords and keys, encrypted on this {device}. It opens with a recovery key you write down.</p>
          <button type="button" className="v-main" onClick={() => void make(null).catch(onError)}>
            Make the vault
          </button>
        </div>
      )}
      {brought && (
        <div className="v-sheet">
          <p>{brought.name} has a vault on it.</p>
          <Join from={brought.name} onJoin={(code) => door.driveJoin(brought.root, code).then(onOpen)} />
        </div>
      )}
      {!state.hasDrives && <FromFile door={door} onOpen={onOpen} onError={onError} />}
    </div>
  );
}

/** the file here is damaged: a whole copy goes in its place, and opens as this one did */
function Mend({ door, state, onOpen }: { door: VaultDoor; state: VaultState; onOpen: () => void }) {
  const [drives] = useDrives(door, state.hasDrives);
  const [says, setSays] = useState<string | null>(null);
  const use = (p: Promise<unknown>) => void p.then(onOpen, (e) => setSays(saidOf(e).says));
  return (
    <>
      <p className="v-quiet">Use a copy from a drive or a file. It opens the way this one did. The damaged file is kept beside it.</p>
      {says && (
        <p className="v-bad" role="alert">
          {says}
        </p>
      )}
      <div className="v-others">
        {drives
          .filter((d) => d.vault === "ours" || d.vault === "other")
          .map((d) => (
            <button key={d.root} type="button" className="v-act" onClick={() => use(door.driveJoin(d.root))}>
              <DriveGlyph />
              Use the one on {d.name}
            </button>
          ))}
        <label className="v-act v-file">
          Pick a file
          <input type="file" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) use(f.arrayBuffer().then((b) => door.take(new Uint8Array(b))));
          }} />
        </label>
      </div>
    </>
  );
}

/** a phone's first vault is usually the computer's */
function FromFile({ door, onOpen, onError }: { door: VaultDoor; onOpen: () => void; onError: (e: unknown) => void }) {
  const [file, setFile] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  return (
    <div className="v-sheet">
      <label className="v-act v-file">
        Bring in the vault from my computer
        <input type="file" onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void f.arrayBuffer().then((b) => setFile({ bytes: new Uint8Array(b), name: f.name }), onError);
        }} />
      </label>
      {file && <Join from={file.name} onJoin={(code) => door.take(file.bytes, code).then(onOpen)} />}
    </div>
  );
}

function Locked({ door, state, device, onOpen }: { door: VaultDoor; state: VaultState; device: string; /** `lost`: opened without the tune, so a new one is offered */ onOpen: (lost: boolean) => void }) {
  const { ways } = state;
  const [other, setOther] = useState<"mail" | "key" | null>(null);
  const [code, setCode] = useState("");
  const [says, setSays] = useState<string | null>(null);
  const [wait, setWait] = useState(Math.ceil(ways.waitMs / 1000));
  const [shut, setShut] = useState(ways.tuneShut);
  const [busy, setBusy] = useState(false);
  const tune = ways.tune !== null && !shut;

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const play = useCallback(
    async (played: number[]): Promise<Verdict> => {
      try {
        await door.tuneOpen(played);
        window.setTimeout(() => onOpen(false), 650);
        return "open";
      } catch (e) {
        const said = saidOf(e);
        if (said.code === "shut") setShut(true);
        const s = await door.state().catch(() => null);
        if (s) setWait(Math.ceil(s.ways.waitMs / 1000));
        if (s?.ways.tuneShut) setShut(true);
        setSays(said.code === "refused" ? "That's not the tune." : said.says);
        return "wrong";
      }
    },
    [door, onOpen],
  );
  const by = (p: Promise<void>, lost: boolean) => {
    setBusy(true);
    setSays(null);
    void p
      .then(
        () => onOpen(lost && ways.canHaveTune),
        (e) => (saidOf(e).code === "closed" ? undefined : setSays(saidOf(e).says)),
      )
      .finally(() => setBusy(false));
  };

  if (state.trouble)
    return (
      <div className="v-lock">
        <LockGlyph size={28} />
        <p className="v-lead">{state.trouble}</p>
        {state.damaged && <Mend door={door} state={state} onOpen={() => onOpen(false)} />}
      </div>
    );
  return (
    <div className="v-scroll">
      <div className="v-lock">
        <p className={`v-lead${says ? " is-bad" : ""}`} role="status">
          {wait > 0 ? `Too many wrong tunes. Wait ${wait > 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait} s`}.` : (says ?? (tune ? "Play your tune" : shut ? "The tune is off after too many wrong ones. Open it another way." : `This ${device} has no tune for this vault yet.`))}
        </p>
        {tune && <TuneLock notes={ways.tune!} dots={ways.tune!} busy={wait > 0} onTune={play} onNote={(n) => n.length === 1 && setSays(null)} />}
        <div className="v-others">
          {ways.face && (
            <button type="button" className="v-act" disabled={busy} onClick={() => by(door.faceOpen(), !tune)}>
              <FaceGlyph />
              Face ID
            </button>
          )}
          {state.canPasskey && state.passkeys.length > 0 && (
            <button type="button" className="v-act" disabled={busy} onClick={() => by(door.passkeyOpen(), !tune)}>
              <PasskeyGlyph />
              Passkey
            </button>
          )}
          {ways.mail && (
            <button type="button" className="v-act" aria-pressed={other === "mail"} onClick={() => (setOther(other === "mail" ? null : "mail"), setSays(null))}>
              <MailGlyph />
              Email code
            </button>
          )}
          <button type="button" className="v-act" aria-pressed={other === "key"} onClick={() => (setOther(other === "key" ? null : "key"), setSays(null))}>
            <PaperGlyph />
            Recovery key
          </button>
        </div>
        {other && (
          <form
            className="v-code-form"
            onSubmit={(e) => {
              e.preventDefault();
              by(other === "mail" ? door.mailOpen(code) : door.recoveryOpen(code), true);
            }}
          >
            <label className="v-field">
              <span>{other === "mail" ? `The code in the email to ${ways.mail}, subject “Foundation vault: reset code”` : "The recovery key you wrote down"}</span>
              <input autoFocus className="is-code" value={code} spellCheck={false} autoComplete="off" autoCapitalize="characters" placeholder="XXXX-XXXX-…" onChange={(e) => setCode(e.target.value)} />
            </label>
            <button type="submit" className="v-main" disabled={busy || !code.trim()}>
              Open
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
