/**
 * The Clipboard's Received tab: what other devices sent here, newest first. Words can be copied
 * again; files open or show in Downloads/Foundation (pictures are also under Captures, as clips).
 */
import { useState } from "react";
import { CopyGlyph } from "../shell/glyphs";
import { bytes, describeItems, type Transfer } from "./model";
import { cancel, openReceived, peerName, useSend } from "./store";
import "./send.css";

const when = (at: number) => new Date(at).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });

function Words({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="recv-words">
      <p>{text}</p>
      <button type="button" className="cb-round" data-tip={copied ? "Copied" : "Copy"} aria-label="Copy" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}>
        <CopyGlyph size={14} />
      </button>
    </div>
  );
}

export function ReceivedRow({ t, from, onOpen, onCancel }: { t: Transfer; from: string; onOpen(path: string, reveal: boolean): void; onCancel(): void }) {
  const files = t.items.filter((i) => i.text === null);
  const state = t.state === "done" ? null : t.state === "moving" ? `${bytes(t.sent)} of ${bytes(t.total)}` : t.state === "asking" ? "Waiting for you" : t.state === "declined" ? "Declined" : t.state === "cancelled" ? "Cancelled" : t.state === "failed" ? `Didn't arrive${t.error ? `: ${t.error}` : ""}` : null;
  return (
    <article className="clip-row recv-row" role="listitem">
      <header>
        <b>{from}</b>
        <span>
          {describeItems(t.items)} · {when(t.at)}
        </span>
        {t.state === "moving" && (
          <button type="button" className="cb-act" onClick={onCancel}>
            Stop
          </button>
        )}
      </header>
      {state && <p className={`recv-state is-${t.state}`}>{state}</p>}
      {t.items.filter((i) => i.text !== null).map((i) => (
        <Words key={i.id} text={i.text!} />
      ))}
      {t.state === "done" &&
        files.map((item) => {
          const path = item.saved;
          return (
            <div key={item.id} className="recv-file">
              <span className="recv-name" data-tip={path}>
                {path ? path.split(/[\\/]/).pop() : item.name}
              </span>
              <span className="recv-size">{bytes(item.size)}</span>
              {path && (
                <>
                  <button type="button" className="cb-act" onClick={() => onOpen(path, false)}>
                    Open
                  </button>
                  <button type="button" className="cb-act" onClick={() => onOpen(path, true)}>
                    Show
                  </button>
                </>
              )}
            </div>
          );
        })}
    </article>
  );
}

export function ReceivedList() {
  const s = useSend();
  const [said, setSaid] = useState<string | null>(null);
  const got = s.transfers.filter((t) => t.direction === "in" && t.state !== "asking");
  if (!got.length)
    return (
      <div className="cb-empty">
        <p>{s.receiving ? "Nothing yet. What another device sends you lands here; pictures also go under Captures." : "Turn on Receive under Send, and what another device sends you lands here."}</p>
      </div>
    );
  return (
    <div className="cb-rows" role="list" aria-label="Received">
      {said && <p className="cb-said">{said}</p>}
      {got.map((t) => (
        <ReceivedRow key={t.id} t={t} from={peerName(t.peer.fingerprint, t.peer.alias)} onOpen={(p, reveal) => void openReceived(p, reveal).catch((e) => setSaid(String(e)))} onCancel={() => void cancel(t.id)} />
      ))}
      {s.saveDir && (
        <p className="cb-where" data-tip={s.saveDir}>
          Kept in {s.saveDir.split(/[\\/]/).filter(Boolean).slice(-2).join(" › ")}
        </p>
      )}
    </div>
  );
}
