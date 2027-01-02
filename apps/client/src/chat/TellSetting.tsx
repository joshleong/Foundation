/**
 * Settings → Notifications (General on the Beta line): whether this device shows a desktop notification when someone mentions me
 * or writes to me directly (chat/notify.ts). Off until a person turns it on; the browser's own question is asked
 * from that press and never on load. *Only mentions and direct messages* is the one mode for now; each
 * conversation's own *Tell me about* (Everything · Mentions · Nothing) still applies, and Nothing is never told.
 *
 * `TellNudge` is the first-run question: a card in ChatForm's corner, *Get told when someone needs you?*, with
 * **Turn on** (the browser asks from that press) and **Not now**. Either answer is kept on this device and the card
 * doesn't come back; the switch here is how to turn it on later.
 */

import { useState } from "react";
import { NOTIFY_WORDS } from "../lib/place";
import { Row, Seg } from "../settings/SettingsSpace";
import { setTell, setTellAsked, useTell } from "./notify";
import { asksToTell, type TellPermission } from "./notifyLogic";
import { IconBell } from "./Icons";
import { toast } from "../state/ui";
import "./tabs/slackguide.css";
import { playPing, setSound, useSound } from "./pingSound";
import { addThisDevice, loadReach, pushedHere, useReach } from "./reach";
import type { PushHere } from "./reachLogic";

export function tellDetail(on: boolean, permission: TellPermission, refused: boolean): string {
  if (permission === "unsupported") return "This window can't show desktop notifications. The bell in the top bar still counts what's said to you.";
  if (permission === "denied") return `${refused ? "This device said no. " : ""}Notifications are blocked for Foundation in the browser's or the system's settings. Allow them there, then turn this on. The bell in the top bar still counts what's said to you.`;
  if (on) return "On for this device: when someone mentions you or writes to you directly and you aren't looking at that conversation, a notification says who and the first line. Conversations you set to Nothing stay quiet.";
  return "Off. The bell in the top bar still counts what's said to you. Turning this on asks this device's permission, once.";
}

export function TellSettingView({ on, permission, refused = false, onChange }: { on: boolean; permission: TellPermission; refused?: boolean; onChange(on: boolean): void }) {
  const can = permission !== "unsupported" && permission !== "denied";
  return (
    <Row name="Mentions and direct messages" detail={<span data-tell-detail>{tellDetail(on, permission, refused)}</span>}>
      <Seg
        label="Desktop notifications for mentions and direct messages"
        value={on && permission === "granted" ? "on" : "off"}
        disabled={!can}
        options={[
          { id: "on", label: "Tell me" },
          { id: "off", label: "Off" },
        ]}
        onChange={(v) => onChange(v === "on")}
      />
    </Row>
  );
}

export function TellSetting() {
  const t = useTell();
  const [refused, setRefused] = useState(false);
  return <TellSettingView on={t.on} permission={t.permission} refused={refused} onChange={(on) => void setTell(on).then((p) => setRefused(on && p !== "granted"))} />;
}

/** ChatForm's first-run card (the same card as Slack's nudge, in the same corner) */
const NUDGE: Record<PushHere, string> = {
  yes: "A notification when you're mentioned, written to or asked into a huddle, even while Foundation is closed. You can change this later in " + NOTIFY_WORDS + ".",
  install: "On an iPhone or iPad, put Foundation on your Home Screen first: Share, then Add to Home Screen. Open it from there and turn this on.",
  blocked: "",
  no: "A desktop notification when you're mentioned or sent a direct message while you're elsewhere. You can change this later in " + NOTIFY_WORDS + ".",
};

export function TellNudgeCard({ onOn, onLater, still = false, can = "no" }: { onOn(): void; onLater(): void; still?: boolean; can?: PushHere }) {
  return (
    <aside className={`fx-nudge ${still ? "is-still" : ""}`} aria-label="Desktop notifications" data-tell-nudge>
      <span className="fx-mono" aria-hidden>
        <IconBell />
      </span>
      <div className="fx-nudge-text">
        <b>Get told when someone needs you?</b>
        <span>{NUDGE[can] || NUDGE.no}</span>
      </div>
      <div className="fx-nudge-acts">
        {can !== "install" && (
          <button type="button" className="f-pill is-accent" onClick={onOn} data-tell-on>
            Turn on
          </button>
        )}
        <button type="button" className="f-pill" onClick={onLater} data-tell-later>
          {can === "install" ? "Got it" : "Not now"}
        </button>
      </div>
    </aside>
  );
}

/** is there something to ask this device's person, once: may it tell them, or (an iPhone's browser) how it could */
export function useTellAsk(): boolean {
  const t = useTell();
  const { can } = useReach();
  return asksToTell(t) || (can === "install" && !t.asked);
}

/** one press, both ways of being told: an open window's own notifications, and the device's while none is open */
async function turnOn() {
  if ((await setTell(true)) !== "granted") return toast("This device said no. Allow notifications for Foundation in the system's settings, then turn them on in " + NOTIFY_WORDS + ".", "bad");
  await loadReach();
  const closed = pushedHere() && (await addThisDevice().then(() => true, () => false));
  toast(closed ? "This device tells you now, even while Foundation is closed" : "Desktop notifications are on for this device");
}

/** the first-run question, live: shown until this device answers it (here or in Settings) */
export function TellNudge() {
  const { can } = useReach();
  if (!useTellAsk()) return null;
  return <TellNudgeCard can={can} onOn={() => void turnOn()} onLater={() => (setTellAsked(), can !== "install" && toast(`Turn notifications on any time in ${NOTIFY_WORDS}`))} />;
}

/** the ping's sound (chat/pingSound.ts): on unless turned off here; choosing On plays it once */
export function SoundSettingView({ on, onChange }: { on: boolean; onChange(on: boolean): void }) {
  return (
    <Row
      name="A sound when you're pinged"
      detail={<span data-sound-detail>{on ? "On for this device: a soft two-note chime when someone mentions you or writes to you directly and you aren't looking at that conversation." : "Off. Mentions still light the bell."}</span>}
    >
      <Seg
        label="A sound for mentions and direct messages"
        value={on ? "on" : "off"}
        options={[
          { id: "on", label: "Sound" },
          { id: "off", label: "Off" },
        ]}
        onChange={(v) => onChange(v === "on")}
      />
    </Row>
  );
}

export function SoundSetting() {
  const on = useSound();
  return <SoundSettingView on={on} onChange={(v) => (setSound(v), v && playPing(true))} />;
}
