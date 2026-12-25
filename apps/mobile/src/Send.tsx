/**
 * The Send tab (docs/send.md): pick photos, a video, files or the clipboard's words, then press a device. The
 * camera and the photo library are iOS's own pickers, opened by the person's press; the app never reads the
 * library itself. Receive is this phone's switch: off, nothing on it listens. What arrives is listed under
 * Received (pictures shown, words copied, files in the Files app), and someone asking comes first.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { bytes, describeItems, groupDevices, type Chip, type Transfer } from "../../client/src/send/model.ts";
import { addByAddress, answer, cancel, hasSend, lookAround, readReceived, rename, sendTo, setReceiving, useSendState, type Picked } from "./send.ts";

const uid = () => Math.random().toString(36).slice(2, 10);

function Asking({ t, onAnswer }: { t: Transfer; onAnswer: (accept: boolean) => void }) {
  const words = t.items.find((i) => i.text !== null)?.text;
  const size = t.items.filter((i) => i.text === null).reduce((n, i) => n + i.size, 0);
  return (
    <section className="face send-ask" role="alertdialog" aria-label={`${t.peer.alias} wants to send you ${describeItems(t.items)}`}>
      <p className="send-ask-who">{t.peer.alias}</p>
      <p className="lead">
        wants to send you {describeItems(t.items)}
        {size ? ` · ${bytes(size)}` : ""}
      </p>
      {words && <p className="send-words">{words.slice(0, 200)}</p>}
      <div className="send-row">
        <button type="button" className="action is-quiet" onClick={() => onAnswer(false)}>
          Decline
        </button>
        <button type="button" className="action" onClick={() => onAnswer(true)}>
          Accept
        </button>
      </div>
    </section>
  );
}

function ReceivedItem({ t }: { t: Transfer }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    let gone = false;
    const made: string[] = [];
    for (const i of t.items)
      if (i.saved && i.mime.startsWith("image/") && i.size < 40 * 1024 * 1024)
        void readReceived(i.saved, i.mime).then((b) => {
          if (gone) return;
          const u = URL.createObjectURL(b);
          made.push(u);
          setUrls((m) => ({ ...m, [i.id]: u }));
        });
    return () => {
      gone = true;
      made.forEach(URL.revokeObjectURL);
    };
  }, [t.id, t.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const share = async (path: string, name: string, mime: string) => {
    const file = new File([await readReceived(path, mime)], name, { type: mime });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => {});
  };
  return (
    <li className="send-got">
      <p className="send-got-head">
        <b>{t.peer.alias}</b> · {describeItems(t.items)}
        {t.state !== "done" && <span className="send-state"> · {t.state === "moving" ? `${bytes(t.sent)} of ${bytes(t.total)}` : t.state}</span>}
      </p>
      {t.items.map((i) =>
        i.text !== null ? (
          <div key={i.id} className="send-words-row">
            <p className="send-words">{i.text}</p>
            <button type="button" className="text-button" onClick={() => void navigator.clipboard?.writeText(i.text!)}>
              Copy
            </button>
          </div>
        ) : t.state === "done" && i.saved ? (
          <div key={i.id} className="send-file">
            {urls[i.id] ? <img src={urls[i.id]} alt={i.name} className="send-thumb" /> : <span className="send-file-name">{i.saved.split(/[\\/]/).pop()}</span>}
            <button type="button" className="text-button" onClick={() => void share(i.saved!, i.name, i.mime)}>
              Share…
            </button>
          </div>
        ) : null,
      )}
    </li>
  );
}

function DeviceButton({ chip, onPress, busy }: { chip: Chip; onPress: () => void; busy: string | null }) {
  return (
    <li>
      <button type="button" className="send-device" disabled={!chip.ready} onClick={onPress}>
        <span className="send-device-name">{chip.name}</span>
        <span className="send-device-note">{busy ?? chip.note}</span>
      </button>
    </li>
  );
}

export function Send() {
  const { info, failed, refresh } = useSendState();
  const [picked, setPicked] = useState<Picked[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const photos = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const now = Date.now();
  const groups = useMemo(() => (info ? groupDevices(info.devices, [], [], info.identity.fingerprint, now) : null), [info, Math.floor(now / 30000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const looked = useRef(false);
  useEffect(() => {
    if (info && !looked.current) {
      looked.current = true;
      void lookAround().catch(() => {});
    }
  }, [info]);

  if (!hasSend)
    return (
      <div className="screen">
        <header className="intro">
          <h1 className="title">Send</h1>
          <p className="lead">Send works in the app on the phone: the simulator has no native side.</p>
        </header>
      </div>
    );
  if (!info) return <div className="screen">{failed && <p className="says">{failed}</p>}</div>;

  const fail = (e: unknown) => setSaid(String(e instanceof Error ? e.message : e));
  // copied now: the input is cleared right after, and a FileList empties with it
  const take = (list: FileList | null) => {
    const files = [...(list ?? [])].map((file) => ({ id: uid(), file }));
    if (files.length) setPicked((p) => [...p, ...files]);
  };
  const out = (fp: string) => info.transfers.find((t) => t.direction === "out" && t.peer.fingerprint === fp && Date.now() - t.at < 60_000);
  const sendTo_ = (chip: Chip) => {
    if (!chip.fingerprint) return;
    if (!picked.length) return setSaid("Pick something to send first: a photo, a file or the clipboard's words.");
    setSaid(null);
    void sendTo(chip.fingerprint, picked)
      .then(() => setPicked([]))
      .catch(fail);
  };
  const asking = info.transfers.filter((t) => t.direction === "in" && t.state === "asking");
  const got = info.transfers.filter((t) => t.direction === "in" && t.state !== "asking");
  const chips = groups ? [...groups.yours, ...groups.team, ...groups.nearby] : [];
  const busyWord = (c: Chip) => {
    const t = c.fingerprint ? out(c.fingerprint) : undefined;
    if (!t) return null;
    return t.state === "waiting" ? "Asking…" : t.state === "moving" ? `${bytes(t.sent)} of ${bytes(t.total)}` : t.state === "done" ? "Sent" : t.state === "declined" ? "Declined" : t.state === "failed" ? `Didn't send${t.error ? `: ${t.error}` : ""}` : null;
  };

  return (
    <div className="screen send">
      <header className="intro send-head">
        <h1 className="title">Send</h1>
        <label className="send-switch">
          <input
            type="checkbox"
            role="switch"
            checked={info.receiving}
            onChange={(e) =>
              void setReceiving(e.target.checked)
                .then(refresh)
                .catch(fail)
            }
          />
          <span aria-hidden />
          Receive
        </label>
      </header>
      <p className="hint">
        This phone is{" "}
        <button
          type="button"
          className="send-name"
          onClick={() => {
            const name = window.prompt("This phone's name to your other devices", info.identity.alias);
            if (name?.trim()) void rename(name).then(refresh).catch(fail);
          }}
        >
          {info.identity.alias}
        </button>{" "}
        to your other devices. {info.receiving ? "You're asked before anything arrives." : "Turn on Receive to be sent things."}
      </p>

      {asking.map((t) => (
        <Asking key={t.id} t={t} onAnswer={(a) => void answer(t.id, a).then(refresh).catch(fail)} />
      ))}

      <section className="group" aria-label="What to send">
        <div className="send-picks">
          <button type="button" className="action is-quiet" onClick={() => camera.current?.click()}>
            Camera
          </button>
          <button type="button" className="action is-quiet" onClick={() => photos.current?.click()}>
            Photos
          </button>
          <button type="button" className="action is-quiet" onClick={() => files.current?.click()}>
            Files
          </button>
          <button
            type="button"
            className="action is-quiet"
            onClick={() =>
              void navigator.clipboard
                ?.readText()
                .then((text) => (text.trim() ? setPicked((p) => [...p, { id: uid(), text }]) : setSaid("The clipboard has no words.")))
                .catch(() => setSaid("The clipboard couldn't be read."))
            }
          >
            Paste
          </button>
        </div>
        <input ref={camera} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => (take(e.target.files), (e.target.value = ""))} />
        <input ref={photos} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => (take(e.target.files), (e.target.value = ""))} />
        <input ref={files} type="file" multiple hidden onChange={(e) => (take(e.target.files), (e.target.value = ""))} />
        {picked.length > 0 && (
          <ul className="send-picked">
            {picked.map((p) => (
              <li key={p.id}>
                <span>{"text" in p ? `“${p.text.slice(0, 40)}”` : `${p.file.name || "photo"} · ${bytes(p.file.size)}`}</span>
                <button type="button" className="text-button" aria-label="Remove" onClick={() => setPicked((all) => all.filter((x) => x.id !== p.id))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {said && (
        <p className="says" role="alert">
          {said}
        </p>
      )}

      <section className="group" aria-labelledby="send-to">
        <div className="send-row">
          <h2 id="send-to" className="label">
            {picked.length ? "Send to" : "Your devices"}
          </h2>
          <button type="button" className="text-button" onClick={() => void lookAround().catch(fail)}>
            Look again
          </button>
        </div>
        {chips.length === 0 ? (
          <p className="empty">No devices yet. Turn on Receive on the computer you want to reach, then Look again.</p>
        ) : (
          <ul className="used send-devices">
            {chips.map((c) => (
              <DeviceButton key={c.key} chip={c} busy={busyWord(c)} onPress={() => sendTo_(c)} />
            ))}
          </ul>
        )}
        {adding ? (
          <form
            className="send-row"
            onSubmit={(e) => {
              e.preventDefault();
              setAdding(false);
              void addByAddress(address).then(refresh).catch(fail);
            }}
          >
            <input className="input is-code" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="192.168.1.20 or office-pc.ts.net" value={address} onChange={(e) => setAddress(e.target.value)} aria-label="A device's address" />
            <button type="submit" className="text-button">
              Add
            </button>
          </form>
        ) : (
          <button type="button" className="text-button" onClick={() => setAdding(true)}>
            Add a device by its address
          </button>
        )}
      </section>

      {got.length > 0 && (
        <section className="group" aria-labelledby="send-got">
          <h2 id="send-got" className="label">
            Received
          </h2>
          <ul className="send-gots">
            {got.map((t) => (
              <ReceivedItem key={t.id} t={t} />
            ))}
          </ul>
          {got.some((t) => t.state === "moving") && (
            <button type="button" className="text-button" onClick={() => got.filter((t) => t.state === "moving").forEach((t) => void cancel(t.id))}>
              Stop receiving this
            </button>
          )}
          <p className="hint">Files are kept in the Files app: On My iPhone › Foundation › Received.</p>
        </section>
      )}
    </div>
  );
}
