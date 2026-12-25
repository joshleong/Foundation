/**
 * Settings → General → Notifications, the part that follows a person (docs/reach.md): this browser or phone while
 * Foundation is closed, the other devices they added, their email, and their quiet hours. The choices are the
 * server's, so they are the same wherever they sign in; adding a device is a press on that device.
 * `ReachSettingView` is presentational (`#/design` draws it from fixtures).
 */

import { useState } from "react";
import type { ReachPrefs } from "@foundation/protocol";
import { Row, Seg } from "../settings/SettingsSpace";
import { toast } from "../state/ui";
import { ago } from "./Message";
import { useChat } from "./model";
import { setTell, useTell } from "./notify";
import { chatCan } from "./serverLogic";
import { addThisDevice, loadReach, removeDevice, removeThisDevice, saveMail, saveReach, tryDevices, tryMail, useReach, type ReachSettings } from "./reach";
import { hereDetail, minutesOf, NIGHT, pauseUntil, quietHere, timeOf, type PushHere } from "./reachLogic";

const said = (e: unknown) => toast((e as Error).message, "bad");

export interface ReachSettingViewProps {
  view: ReachSettings;
  can: PushHere;
  /** this device is on the list */
  here: boolean;
  busy?: boolean;
  now?: number;
  onHere(on: boolean): void;
  onTry(): void;
  onRemove(id: string): void;
  onPrefs(p: Partial<ReachPrefs>): void;
  onMail(keys: Record<string, string>): void;
  onTryMail(): void;
}

export function ReachSettingView(p: ReachSettingViewProps) {
  const { prefs, devices, mail, keys } = p.view;
  const q = prefs.quiet;
  const paused = (prefs.pausedUntil ?? 0) > (p.now ?? Date.now());
  const mailWords =
    mail.state === "needs-setup" ? "This server can't send email yet: an admin adds a mail key first."
    : mail.state === "needs-address" ? "This server has no address an email could bring you back to: it needs a public https one (docs/hosting.md)."
    : prefs.email ? `To ${mail.address}: when you're asked into a huddle and aren't here, and when a mention or a direct message has waited ten minutes. At most one an hour for messages.`
    : "Off. Nothing from ChatForm is emailed to you.";
  return (
    <>
      <Row name="While Foundation is closed" detail={<span data-reach-here>{hereDetail(p.can, p.here)}</span>}>
        {devices.length > 0 && (
          <button type="button" className="f-pill" onClick={p.onTry} disabled={p.busy} data-reach-try>
            Try it
          </button>
        )}
        {(p.can === "yes" || p.here) && (
          <Seg
            label="Tell this device while Foundation is closed"
            value={p.here ? "on" : "off"}
            disabled={p.busy}
            options={[
              { id: "on", label: "Tell me" },
              { id: "off", label: "Off" },
            ]}
            onChange={(v) => p.onHere(v === "on")}
          />
        )}
      </Row>
      {devices.map((d) => (
        <Row key={d.id} name={d.here ? `${d.label} (this one)` : d.label} detail={d.toldAt ? `Last told ${ago(d.toldAt, p.now)}` : `Added ${ago(d.createdAt, p.now)}`}>
          <button type="button" className="f-pill" onClick={() => p.onRemove(d.id)} aria-label={`Stop telling ${d.label}`} data-reach-remove={d.id}>
            Stop
          </button>
        </Row>
      ))}
      <Row name="Pause" detail={paused ? `Your devices wait until ${new Date(prefs.pausedUntil!).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}. The bell still lights.` : "Hold everything your devices tell you for a while."}>
        {paused ? (
          <button type="button" className="f-pill" onClick={() => p.onPrefs({ pausedUntil: null })} data-reach-resume>
            Resume
          </button>
        ) : (
          <>
            <button type="button" className="f-pill" onClick={() => p.onPrefs({ pausedUntil: pauseUntil("hour") })} data-reach-pause="hour">
              For an hour
            </button>
            <button type="button" className="f-pill" onClick={() => p.onPrefs({ pausedUntil: pauseUntil("tomorrow") })} data-reach-pause="tomorrow">
              Until tomorrow
            </button>
          </>
        )}
      </Row>
      <Row name="Quiet hours" detail={q ? "Your devices wait until these are over. A huddle you're asked into then isn't shown late; it still goes to your email." : "Off. Your devices tell you at any hour."}>
        {q && (
          <span className="reach-hours">
            <input className="places-field" type="time" value={timeOf(q.from)} aria-label="Quiet from" onChange={(e) => { const m = minutesOf(e.target.value); if (m !== null) p.onPrefs({ quiet: quietHere(m, q.to) }); }} />
            <span>to</span>
            <input className="places-field" type="time" value={timeOf(q.to)} aria-label="Quiet until" onChange={(e) => { const m = minutesOf(e.target.value); if (m !== null) p.onPrefs({ quiet: quietHere(q.from, m) }); }} />
          </span>
        )}
        <Seg
          label="Quiet hours"
          value={q ? "on" : "off"}
          options={[
            { id: "on", label: "On" },
            { id: "off", label: "Off" },
          ]}
          onChange={(v) => p.onPrefs({ quiet: v === "on" ? quietHere(NIGHT.from, NIGHT.to) : null })}
        />
      </Row>
      <Row name="Email" detail={<span data-reach-mail={mail.state}>{mailWords}</span>}>
        <Seg
          label="Email me"
          value={prefs.email ? "on" : "off"}
          disabled={mail.state !== "ready"}
          options={[
            { id: "on", label: "Email me" },
            { id: "off", label: "Off" },
          ]}
          onChange={(v) => p.onPrefs({ email: v === "on" })}
        />
      </Row>
      {mail.state === "ready" && prefs.email && (
        <Row name="What an email says" detail={prefs.words ? "Who, where and their words. The words then also sit in your mailbox." : "Who and where, and a link back. The words stay in ChatForm."}>
          <Seg
            label="What an email says"
            value={prefs.words ? "words" : "who"}
            options={[
              { id: "who", label: "Who and where" },
              { id: "words", label: "Their words too" },
            ]}
            onChange={(v) => p.onPrefs({ words: v === "words" })}
          />
        </Row>
      )}
      {keys && <MailKeys keys={keys} ready={mail.state === "ready"} busy={p.busy} onMail={p.onMail} onTry={p.onTryMail} />}
    </>
  );
}

/** an admin's part: the mail service's key and the address emails come from. What is set is named, never shown */
function MailKeys({ keys, ready, busy, onMail, onTry }: { keys: NonNullable<ReachSettings["keys"]>; ready: boolean; busy?: boolean; onMail(k: Record<string, string>): void; onTry(): void }) {
  const [key, setKey] = useState("");
  const [from, setFrom] = useState("");
  const k = keys.find((x) => x.key === "RESEND_API_KEY"), f = keys.find((x) => x.key === "REACH_MAIL_FROM");
  const next = { ...(key.trim() ? { RESEND_API_KEY: key.trim() } : {}), ...(from.trim() ? { REACH_MAIL_FROM: from.trim() } : {}) };
  return (
    <Row name="The server's email" detail="For admins. Emails go through Resend (resend.com): a key that may send, and an address on a domain verified there. The key is sealed on the server and never shown again.">
      <form
        className="reach-mail"
        onSubmit={(e) => {
          e.preventDefault();
          if (!Object.keys(next).length) return;
          onMail(next);
          setKey("");
          setFrom("");
        }}
      >
        <input className="places-field" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={k?.set ? `Key set${k.tail ? ` (…${k.tail})` : ""}` : "Resend key (re_…)"} aria-label="Resend key" data-reach-key />
        <input className="places-field" type="text" inputMode="email" autoComplete="off" value={from} onChange={(e) => setFrom(e.target.value)} placeholder={f?.set ? "From address set" : "chat@your-domain"} aria-label="From address" data-reach-from />
        <button type="submit" className="f-pill" disabled={busy || !Object.keys(next).length} data-reach-save>
          Save
        </button>
        <button type="button" className="f-pill" disabled={busy || !ready} onClick={onTry} data-reach-try-mail>
          Email me a test
        </button>
      </form>
    </Row>
  );
}

export function ReachSetting() {
  const chat = useChat();
  const r = useReach();
  const tell = useTell();
  const [busy, setBusy] = useState(false);
  if (!chatCan(chat.remote, chat.features, "reach")) return null;
  if (!r.view) return r.why ? <Row name="Your devices and your email" detail={`Couldn't be read: ${r.why}`}><button type="button" className="f-pill" onClick={() => void loadReach()}>Try again</button></Row> : null;
  const run = (what: Promise<unknown>) => {
    setBusy(true);
    void what.catch(said).finally(() => setBusy(false));
  };
  return (
    <ReachSettingView
      view={r.view}
      can={r.can}
      here={!!r.here}
      busy={busy}
      onHere={(on) => run((on ? addThisDevice() : removeThisDevice()).then(() => {
        // the device has just said yes: an open window tells too, unless its person has already chosen
        if (on && !tell.asked) void setTell(true);
        toast(on ? "This device is told now, even while Foundation is closed" : "This device isn't told any more");
      }))}
      onTry={() => run(tryDevices().then((n) => toast(n ? `Told ${n} device${n === 1 ? "" : "s"}. It shows in a moment.` : "No device could be reached. Turn it off and on again on that device.", n ? undefined : "bad")))}
      onRemove={(id) => run(removeDevice(id))}
      onPrefs={(x) => run(saveReach(x))}
      onMail={(k) => run(saveMail(k).then(() => toast("Saved on the server")))}
      onTryMail={() => run(tryMail().then((x) => toast(x.said, x.ok ? undefined : "bad")))}
    />
  );
}
