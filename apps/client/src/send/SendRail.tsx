/**
 * Send, in the Clipboard (docs/send.md): the devices you can send to, unfolded from the mark at the bar's right end.
 * One field finds them: opening it searches this network for other Foundations, what is typed picks among those found,
 * and an address typed is asked by itself. Drop files on a device, pull a clip onto it, or press it for the
 * clipboard's words and a file picker. Receive is this device's switch: until it is on, nothing here listens.
 * `RailView` draws; `SendRail` feeds it from the shell, and #/design feeds it a specimen.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Tick } from "../capture/Bits";
import { CLIP_MIME } from "../capture/clip";
import { filesOf, getClips } from "../capture/store";
import { CloseGlyph, ComputerGlyph, SendGlyph } from "../shell/glyphs";
import { bytes, groupDevices, isAddress, lookLine, matching, type Chip, type Groups, type Look, type Transfer } from "./model";
import { addByAddress, lookAround, lookOnce, rename, sendTo, setReceiving, useSend, type Outgoing } from "./store";
import "./send.css";

export const PhoneGlyph = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
    <rect x="4.3" y="1.8" width="7.4" height="12.4" rx="1.8" />
    <path d="M7.1 12h1.8" />
  </svg>
);

/** a radar's rings: they go out one after another while the network is searched */
export const LookGlyph = ({ size = 16 }: { size?: number }) => (
  <svg className="send-radar" width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round">
    <circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
    <path d="M5.3 10.7a3.8 3.8 0 0 1 0-5.4M10.7 5.3a3.8 3.8 0 0 1 0 5.4" />
    <path d="M3.2 12.8a6.8 6.8 0 0 1 0-9.6M12.8 3.2a6.8 6.8 0 0 1 0 9.6" />
  </svg>
);

export interface RailProps {
  alias: string;
  receiving: boolean;
  looking: boolean;
  /** how far the search is; null before it has said */
  look: Look | null;
  /** a search has been made since this was opened */
  looked: boolean;
  groups: Groups;
  /** the latest transfer out to each device, by fingerprint */
  outgoing: Record<string, Transfer>;
  said: string | null;
  onReceive(on: boolean): void;
  onLook(): void;
  onSend(chip: Chip, items: Outgoing[]): void;
  onPick(chip: Chip): void;
  onAdd(address: string): void;
  onRename(alias: string): void;
  onDismiss(): void;
}

function Progress({ t }: { t: Transfer }) {
  const word = t.state === "waiting" ? "Asking…" : t.state === "moving" ? `${bytes(t.sent)} of ${bytes(t.total)}` : t.state === "done" ? "Sent" : t.state === "declined" ? "Declined" : t.state === "failed" ? "Didn't send" : t.state === "cancelled" ? "Cancelled" : "";
  const frac = t.total ? t.sent / t.total : t.state === "done" ? 1 : 0;
  return (
    <span className={`send-progress is-${t.state}`} data-tip={t.error ?? undefined}>
      {(t.state === "moving" || t.state === "waiting") && (
        <span className="send-bar" aria-hidden>
          <i style={{ width: `${Math.round(frac * 100)}%` }} />
        </span>
      )}
      {t.state === "done" && <Tick size={12} />}
      <span>{word}</span>
    </span>
  );
}

function DeviceChip({ chip, out, onSend, onPick }: { chip: Chip; out?: Transfer; onSend: RailProps["onSend"]; onPick: RailProps["onPick"] }) {
  const [over, setOver] = useState(false);
  const live = out && (out.state === "waiting" || out.state === "moving");
  const recent = out && !live && Date.now() - out.at < 60_000;
  const drop = async (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!chip.ready) return;
    const clip = e.dataTransfer.getData(CLIP_MIME);
    if (clip) {
      const c = getClips().find((x) => x.id === clip);
      const file = c && (await filesOf(c))[0];
      if (file) onSend(chip, [{ file, name: file.name }]);
      return;
    }
    const files = [...e.dataTransfer.files];
    if (files.length) onSend(chip, files.map((f) => ({ file: f, name: f.name })));
  };
  return (
    <div
      role="listitem"
      className={`send-chip${chip.ready ? " is-ready" : ""}${chip.live ? " is-live" : ""}${over ? " is-over" : ""}`}
      data-device={chip.key}
      onDragOver={(e) => {
        if (!chip.ready) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => void drop(e)}
    >
      <button type="button" className="send-chip-face" disabled={!chip.ready} onClick={() => onPick(chip)} aria-label={`Send to ${chip.name}`}>
        <span className="send-chip-glyph">{chip.deviceType === "mobile" ? <PhoneGlyph /> : <ComputerGlyph />}</span>
        <span className="send-chip-words">
          <b>{chip.name}</b>
          <span>
            {chip.owner && !chip.mine && (
              <>
                <i className="send-owner" style={{ ["--owner" as string]: chip.owner.color }} />
                {chip.owner.name} ·{" "}
              </>
            )}
            {chip.note}
          </span>
        </span>
      </button>
      {(live || recent) && out && <Progress t={out} />}
    </div>
  );
}

function Group({ name, chips, props }: { name: string; chips: Chip[]; props: RailProps }) {
  if (!chips.length) return null;
  return (
    <div className="send-group">
      <p className="send-eyebrow">{name}</p>
      <div className="send-chips" role="list" aria-label={name}>
        {chips.map((c) => (
          <DeviceChip key={c.key} chip={c} out={c.fingerprint ? props.outgoing[c.fingerprint] : undefined} onSend={props.onSend} onPick={props.onPick} />
        ))}
      </div>
    </div>
  );
}

const all = (g: Groups) => [...g.yours, ...g.team, ...g.nearby, ...g.tailnet];

/** the search and the address, in one field */
function Finder({ props, typed, setTyped, shown }: { props: RailProps; typed: string; setTyped: (v: string) => void; /** how many of the devices match */ shown: number }) {
  const { looking, look, looked, groups } = props;
  const add = isAddress(typed) && !shown;
  return (
    <form
      className={`send-find${looking ? " is-looking" : ""}`}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (add) return props.onAdd(typed.trim()), setTyped("");
        if (!looking) props.onLook();
      }}
    >
      <div className="send-field">
        <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Escape" && typed && (e.stopPropagation(), setTyped(""))} placeholder="Find a device, or type its address" aria-label="Find a device by its name, or type its address" spellCheck={false} autoComplete="off" autoCapitalize="off" />
        <button type="submit" className="cb-act send-look" disabled={looking && !add} data-tip={add ? "Ask that address" : "Search this network for other Foundations"}>
          {!add && <LookGlyph />}
          <span>{add ? "Add" : "Search"}</span>
        </button>
        {looking && !!look?.of && <progress className="send-far" value={look.asked} max={look.of} aria-label="How much of the network was asked" />}
      </div>
      <p className="send-line" role="status">
        {typed.trim() && !shown ? (add ? `No device here is called that. Add asks “${typed.trim()}” itself.` : "No device here is called that.") : lookLine(look, looking, all(groups).filter((c) => c.ready).length, looked)}
      </p>
    </form>
  );
}

export function RailView(props: RailProps) {
  const { receiving, alias, said } = props;
  const [naming, setNaming] = useState(false);
  const [typed, setTyped] = useState("");
  const groups = matching(props.groups, typed);
  const near = (foundation: boolean) => groups.nearby.filter((c) => c.foundation === foundation);
  return (
    <section className="cb-send" aria-label="Send to a device">
      <header className="send-head">
        <span className="send-title">
          <SendGlyph size={14} />
          <b>Send</b>
          {naming ? (
            <form
              className="send-rename"
              onSubmit={(e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget).get("alias")?.toString().trim();
                if (v && v !== alias) props.onRename(v);
                setNaming(false);
              }}
            >
              <input name="alias" defaultValue={alias} autoFocus maxLength={64} aria-label="This device's name to others" onBlur={(e) => e.currentTarget.form?.requestSubmit()} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setNaming(false))} />
            </form>
          ) : (
            <button type="button" className="send-me" data-tip="This device's name to others: press to change it" onClick={() => setNaming(true)}>
              as {alias}
            </button>
          )}
        </span>
        <label className="send-switch" data-tip={receiving ? "Others can send to this device; you're asked each time" : "Nothing can reach this device until you turn this on"}>
          <input type="checkbox" role="switch" checked={receiving} onChange={(e) => props.onReceive(e.target.checked)} />
          <span aria-hidden />
          Receive
        </label>
      </header>
      <Finder props={props} typed={typed} setTyped={setTyped} shown={all(groups).length} />
      {said && (
        <p className="send-said" role="alert">
          <span>{said}</span>
          <button type="button" className="cb-x" aria-label="Dismiss" onClick={props.onDismiss}>
            <CloseGlyph size={12} />
          </button>
        </p>
      )}
      <Group name="Yours" chips={groups.yours} props={props} />
      <Group name="Your team's" chips={groups.team} props={props} />
      <Group name="Foundation, nearby" chips={near(true)} props={props} />
      <Group name="Other apps, nearby" chips={near(false)} props={props} />
      <Group name="On your tailnet" chips={groups.tailnet} props={props} />
    </section>
  );
}

/** how many devices can be sent to now, and whether one is being sent something: what the bar's mark says */
export function useReach(): { ready: number; busy: boolean; receiving: boolean; looking: boolean } {
  const s = useSend();
  const now = Date.now();
  return {
    ready: all(groupDevices(s.devices, s.team, [], s.identity?.fingerprint ?? null, now)).filter((c) => c.ready).length,
    busy: s.transfers.some((t) => t.state === "moving" || t.state === "waiting"),
    receiving: s.receiving,
    looking: s.looking,
  };
}

/** the rail, fed by the desktop shell; nothing where Send isn't */
export function SendRail() {
  const s = useSend();
  const [said, setSaid] = useState<string | null>(null);
  const [pick, setPick] = useState<Chip | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const now = Date.now();
  const groups = useMemo(() => groupDevices(s.devices, s.team, s.tailnet, s.identity?.fingerprint ?? null, now), [s.devices, s.team, s.tailnet, s.identity, Math.floor(now / 30000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const outgoing = useMemo(() => {
    const o: Record<string, Transfer> = {};
    for (const t of [...s.transfers].reverse()) if (t.direction === "out") o[t.peer.fingerprint] = t;
    return o;
  }, [s.transfers]);
  const fail = (e: unknown) => setSaid(String(e instanceof Error ? e.message : e));
  // opening it is the ask: it searches at once, unless it just has
  const here = s.available && !!s.identity;
  useEffect(() => {
    if (here) void lookOnce().catch(fail);
  }, [here]);
  if (!here || !s.identity) return null;
  const send = (chip: Chip, items: Outgoing[]) => {
    if (!chip.fingerprint) return;
    setSaid(null);
    void sendTo(chip.fingerprint, items).catch(fail);
  };
  return (
    <>
      <RailView
        alias={s.identity.alias}
        receiving={s.receiving}
        looking={s.looking}
        look={s.look}
        looked={s.lookedAt > 0}
        groups={groups}
        outgoing={outgoing}
        said={said}
        onReceive={(on) => void setReceiving(on).catch(fail)}
        onLook={() => void lookAround().catch(fail)}
        onSend={send}
        onPick={setPick}
        onAdd={(a) => void addByAddress(a).catch(fail)}
        onRename={(a) => void rename(a).catch(fail)}
        onDismiss={() => setSaid(null)}
      />
      {pick && (
        <div className="send-pick" role="dialog" aria-label={`Send to ${pick.name}`}>
          <span>To {pick.name}</span>
          <button type="button" className="cb-act" onClick={() => files.current?.click()}>
            Files…
          </button>
          <button
            type="button"
            className="cb-act"
            onClick={() =>
              void navigator.clipboard
                .readText()
                .then((text) => (text.trim() ? send(pick, [{ text }]) : setSaid("The clipboard has no words to send.")))
                .catch(() => setSaid("The clipboard can't be read here. Paste into a note and send that."))
                .finally(() => setPick(null))
            }
          >
            The clipboard's words
          </button>
          <button type="button" className="cb-x" aria-label="Cancel" onClick={() => setPick(null)}>
            <CloseGlyph size={12} />
          </button>
          <input
            ref={files}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              if (list.length) send(pick, list.map((f) => ({ file: f, name: f.name })));
              e.target.value = "";
              setPick(null);
            }}
          />
        </div>
      )}
    </>
  );
}
