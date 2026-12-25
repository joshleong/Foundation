/**
 * Someone wants to send this device something: the person here answers, and nothing is written
 * before they do (docs/send.md, rule 2). Shown over the app wherever the person is, as the call chip
 * is, until it is answered or the sender gives up (two minutes, then it is declined).
 */
import { bytes, describeItems, type Transfer } from "./model";
import { answer, peerName, useSend } from "./store";
import { PhoneGlyph } from "./SendRail";
import { ComputerGlyph } from "../shell/glyphs";
import "./send.css";

export function AskCard({ t, from, onAnswer }: { t: Transfer; from: string; onAnswer(accept: boolean): void }) {
  const words = t.items.filter((i) => i.text !== null);
  const size = t.items.filter((i) => i.text === null).reduce((n, i) => n + i.size, 0);
  return (
    <div className="send-ask" role="alertdialog" aria-label={`${from} wants to send you ${describeItems(t.items)}`}>
      <span className="send-chip-glyph">{t.peer.deviceType === "mobile" ? <PhoneGlyph /> : <ComputerGlyph />}</span>
      <div className="send-ask-words">
        <b>{from}</b>
        <span>
          wants to send you {describeItems(t.items)}
          {size > 0 ? ` · ${bytes(size)}` : ""}
        </span>
        {words.length > 0 && <q className="send-ask-text">{words[0].text!.slice(0, 160)}</q>}
        {t.items.length - words.length > 0 && t.items.length - words.length <= 3 && (
          <span className="send-ask-names">{t.items.filter((i) => i.text === null).map((i) => i.name).join(", ")}</span>
        )}
      </div>
      <div className="send-ask-acts">
        <button type="button" className="f-pill" onClick={() => onAnswer(false)}>
          Decline
        </button>
        <button type="button" className="f-pill is-primary" onClick={() => onAnswer(true)} autoFocus>
          Accept
        </button>
      </div>
    </div>
  );
}

/** every transfer waiting on this person, newest on top */
export function SendAsks() {
  const s = useSend();
  const asking = s.transfers.filter((t) => t.direction === "in" && t.state === "asking");
  if (!asking.length) return null;
  return (
    <div className="send-asks">
      {asking.map((t) => (
        <AskCard key={t.id} t={t} from={peerName(t.peer.fingerprint, t.peer.alias)} onAnswer={(accept) => void answer(t.id, accept)} />
      ))}
    </div>
  );
}
