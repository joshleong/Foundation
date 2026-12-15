import { useEffect, useRef, useState } from "react";
import { meetingHelpers, type MeetingSeat, type MeetingVoice, type Mood } from "@foundation/protocol";
import { Avatar } from "../characters/Avatar";
import { meetingSeats, useRoster, type RosterCharacter } from "../characters/roster";
import { playVoice } from "../lib/meetingAudio";
import { api } from "../lib/api";
import "./meeting.css";

type Options = { kokoro: boolean; elevenlabs: boolean };
export function useVoiceChoice(open: boolean) {
  const [options, setOptions] = useState<Options | null>(null);
  const [voice, choose] = useState<MeetingVoice>("text");
  const [confirmed, confirm] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setOptions(null);
    confirm(false);
    void api<Options>("/api/meeting-voice").catch(() => ({ kokoro: false, elevenlabs: false })).then((o) => {
      if (!active) return;
      setOptions(o);
      choose(o.kokoro ? "kokoro" : "text");
    });
    return () => { active = false; };
  }, [open]);
  return { options, voice, choose, confirmed, confirm };
}

export function VoiceChoice({ choice }: { choice?: ReturnType<typeof useVoiceChoice> }) {
  const [sample, setSample] = useState("");
  const [error, setError] = useState(false);
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const { options, voice, choose, confirmed, confirm } = choice ?? {
    options: { kokoro: true, elevenlabs: true }, voice: "kokoro", confirmed: false,
    choose: () => {}, confirm: () => {},
  };
  function preview(name: string) {
    stop.current?.();
    setError(false);
    if (sample === name) return setSample("");
    setSample(name);
    stop.current = playVoice("preview", (failed) => { setSample(""); setError(failed); }, name);
  }
  return <div className="meeting-agents">
    <label className="huddle-pop-row">AI voice
      <select className="meeting-topics" value={voice} disabled={!options || !choice} onChange={(e) => {
        stop.current?.();
        setSample("");
        setError(false);
        confirm(false);
        choose(e.target.value as MeetingVoice);
      }}>
        <option value="kokoro" disabled={!options?.kokoro}>Kokoro · local</option>
        <option value="elevenlabs" disabled={!options?.elevenlabs}>ElevenLabs · API</option>
        <option value="text">{options ? "Text only" : "Checking voices…"}</option>
      </select>
    </label>
    {voice === "kokoro" && <div className="huddle-pop-choices">
      {["Piper", "Sage"].map((name) => <button key={name} type="button" disabled={!choice} className="f-pill" onClick={() => preview(name)}>
        {sample === name ? "Stop" : "Preview"} {name}
      </button>)}
    </div>}
    {error && <span className="huddle-pop-note" role="status">Couldn’t play this voice.</span>}
    {options && !options.kokoro && !options.elevenlabs && <p className="huddle-pop-note">Install Kokoro or configure ElevenLabs on the host for spoken replies.</p>}
    {voice === "elevenlabs" && <label className="huddle-pop-check">
      <input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
      Send this agent’s replies to ElevenLabs for speech. Each reply uses paid credits.
    </label>}
  </div>;
}

/** Design specimen uses the same paired seats as a room with both helpers. */
export function HelperFace({ name, talking }: { name: string; talking: boolean }) {
  const chars = meetingSeats(useRoster(), Object.keys(meetingHelpers));
  return <MeetingAvatar name={name} character={chars[name]} mood={talking ? "talking" : "idle"} />;
}

/** The roster owns the face. Keep the local animation until the canvas or its portrait can take over. */
export function MeetingAvatar({ name, character, mood }: { name: string; character?: RosterCharacter; mood: Mood }) {
  return <div className="meeting-avatar" data-meeting-avatar={name} data-mood={mood} aria-hidden="true">
    {character && <Avatar key={character.id} character={character} mood={mood} framing="bust" />}
    <FallbackFace name={name} talking={mood === "talking"} />
  </div>;
}

function FallbackFace({ name, talking }: { name: string; talking: boolean }) {
  const sage = name === "Sage";
  const color = sage ? "var(--color-crew-2)" : name === "Piper" ? "var(--color-crew-1)" : "var(--color-agent)";
  return <svg className="meeting-face" viewBox="0 0 100 88" aria-hidden="true" fill={color}>
    {sage ? <path d="M47 18Q35 3 23 9Q21 23 47 22M52 22Q57 2 77 5Q75 23 52 22" /> :
      <><rect x="47" y="8" width="6" height="20" /><circle cx="50" cy="8" r="6" /><rect x="3" y="37" width="94" height="24" rx="10" /></>}
    <rect x="10" y="18" width="80" height="62" rx={sage ? 30 : 20} />
    <rect x="18" y="27" width="64" height="42" rx="18" fill="var(--color-panel)" />
    {sage && <path fill="none" stroke="var(--color-crew-2)" strokeWidth="2.5" d="M25 44a11 11 0 1 0 22 0a11 11 0 1 0 -22 0M47 44h6M53 44a11 11 0 1 0 22 0a11 11 0 1 0 -22 0"/>}
    {[36,64].map((x) => <rect key={x} x={x-3} y="39" width="6" height="10" rx="3" />)}
    {talking ? <ellipse cx="50" cy="59" rx="5" ry="4" /> : <path d="M44 57q6 5 12 0q-6 10-12 0" />}
  </svg>;
}

export function MeetingAgents({ seats, invite }: { seats: MeetingSeat[]; invite?: (name: string, options: Pick<MeetingSeat, "helper">) => void }) {
  if (seats.length >= 3) return null;
  const available = (Object.keys(meetingHelpers) as (keyof typeof meetingHelpers)[]).filter((name) =>
    !seats.some((seat) => seat.name.toLowerCase() === name.toLowerCase()));
  if (!available.length) return null;
  return <div className="meeting-agents">
    <p className="huddle-pop-note">Local agents use rules to chime in. Ask by name to hear recent actions or decisions.</p>
    <div className="huddle-pop-choices">
      {available.map((name) =>
        <button key={name} type="button" className="f-pill is-agent" disabled={!invite} onClick={() => invite?.(name, { helper: name })}>
          {name} · {meetingHelpers[name].role}
        </button>)}
    </div>
  </div>;
}
