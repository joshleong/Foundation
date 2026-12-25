/** The same device menu before and during the call. If a microphone fails on join,
 * open the picker once so the person sees what happened and can try another input. */
import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { springs } from "@foundation/ui";
import type { HuddleRoom, RoomView } from "../lib/huddle";
import { canPickSpeaker, deviceName, listDevices, loadChoice, saveChoice, setSpeaker, speaker, type DeviceChoice, type DeviceKind, type DeviceState } from "../lib/media";
import { moverOf } from "../lib/cameraMove";
import { CameraPill } from "./CameraAim";
import { CamGlyph, CamOffGlyph, ChevronGlyph, MicGlyph, MicOffGlyph, SpeakerGlyph } from "./callGlyphs";

type Input = Pick<MediaDeviceInfo, "deviceId" | "kind" | "label">;
type Lists = Record<DeviceKind | "out", Input[]>;
const sampleDevices: Lists = {
  mic: [{ deviceId: "mic", kind: "audioinput", label: "Desk microphone" }, { deviceId: "headset", kind: "audioinput", label: "USB headset" }],
  cam: [{ deviceId: "cam", kind: "videoinput", label: "Integrated camera" }, { deviceId: "external", kind: "videoinput", label: "Studio camera" }],
  out: [],
};

const trouble = (d: DeviceState) => d.state !== "on" && d.state !== "off";

export function deviceTone(view: Pick<RoomView, "mic" | "cam">): "off" | "ok" | "warn" | "bad" {
  if (trouble(view.mic)) return "bad";
  if (trouble(view.cam)) return "warn";
  if (view.mic.state === "off" && view.cam.state === "off") return "off";
  return "ok";
}

export function deviceTip(view: Pick<RoomView, "mic" | "cam">) {
  const say = (k: DeviceKind, d: DeviceState) => {
    const what = k === "mic" ? "Microphone" : "Camera";
    if (d.state === "on") return `${what}: ${d.label || "on"}`;
    if (d.state === "blocked") return `${what}: blocked`;
    if (d.state === "none") return `${what}: none found`;
    if (d.state === "busy") return `${what}: in use elsewhere`;
    if (d.state === "unavailable") return `${what}: can't be reached here`;
    if (d.state === "off") return `${what}: off`;
    return `${what}: not working`;
  };
  return `${say("mic", view.mic)} · ${say("cam", view.cam)}`;
}

type SettingsProps = { room: HuddleRoom; view: RoomView; sample?: never } |
  { room?: never; view?: never; sample?: boolean };

export function DeviceChip(props: SettingsProps) {
  const { view } = props;
  const [open, setOpen] = useState(false);
  const opened = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const tone = view ? deviceTone(view) : "off";

  useEffect(() => {
    if (opened.current || !view || view.mic.state === "off") return;
    opened.current = true;
    if (trouble(view.mic)) setOpen(true);
  }, [view?.mic.state]);

  return (
    <div className="huddle-ctl-anchor">
      <button ref={trigger} type="button" className={`huddle-ctl huddle-devices${tone === "off" ? "" : " is-" + tone}`}
        data-tip={view ? "Device settings · " + deviceTip(view) : "Choose camera and microphone"} aria-label="Device settings"
        aria-haspopup="dialog" aria-controls={open ? id : undefined} aria-expanded={open}
        data-huddle-devices={tone} onClick={() => setOpen((o) => !o)}>
        <SettingsGear />
        {tone !== "off" && <span className={`f-dot is-${tone}`} aria-hidden />}
      </button>
      <AnimatePresence>{open && <DevicePop {...props} id={id} trigger={trigger} onClose={() => setOpen(false)} />}</AnimatePresence>
    </div>
  );
}

function DevicePop({ room, view, sample, id, trigger, onClose }: SettingsProps & {
  id: string; trigger: React.RefObject<HTMLButtonElement | null>; onClose(): void;
}) {
  const [lists, setLists] = useState<Lists>(sample ? sampleDevices : { mic: [], cam: [], out: [] });
  const [choice, setChoice] = useState<DeviceChoice>(() => sample ? {} : loadChoice());
  const [out, setOut] = useState(speaker());
  const box = useRef<HTMLDivElement>(null);

  // Enumeration alone never starts a camera or mic. Only the join button opens them.
  useEffect(() => {
    if (sample) return;
    let live = true;
    const load = () => void listDevices().then((l) => live && setLists(l));
    load();
    navigator.mediaDevices?.addEventListener?.("devicechange", load);
    return () => {
      live = false;
      navigator.mediaDevices?.removeEventListener?.("devicechange", load);
    };
  }, [sample, view?.mic.state, view?.cam.state, view?.mic.deviceId, view?.cam.deviceId]);
  useEffect(() => {
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !trigger.current?.contains(t)) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      // an open list takes the first Escape
      if (e.key !== "Escape" || (CSS.supports("selector(:open)") && box.current?.querySelector("select:open"))) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
      trigger.current?.focus({ preventScroll: true });
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("focusin", away, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("focusin", away, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [onClose, trigger]);

  function beforeJoin(kind: DeviceKind, title: string) {
    const items = lists[kind].filter(d => d.deviceId && d.deviceId !== "default");
    const selected = items.some(d => d.deviceId === choice[kind]) ? choice[kind] : "";
    return <Device kind={kind} title={title}>
      <select aria-label={title} value={selected} onChange={e => {
        const picked = { [kind]: e.target.value };
        setChoice(current => ({ ...current, ...picked }));
        if (!sample) saveChoice(picked);
      }}>
        <option value="">System default</option>
        {items.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{deviceName(d, i)}</option>)}
      </select>
    </Device>;
  }

  const micTrack = view?.local?.getAudioTracks()[0] ?? null;
  const mover = view && !view.camOff ? moverOf(view.local?.getVideoTracks()[0]) : null;
  return (
    <motion.div ref={box} id={id} className="huddle-pop huddle-device-pop f-glass wheel-own" role="dialog" aria-label="Devices" initial={{ opacity: 0, y: 6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 4, scale: 0.98 }} transition={{ type: "spring", ...springs.pop }}>
      {room && view ? <>
        <DeviceRow kind="mic" title="Microphone" state={view.mic} list={lists.mic} onPick={(id) => void room.useDevice("mic", id)} onRetry={() => void room.retryDevice("mic")}>
          {micTrack && view.mic.state === "on" && <Level track={micTrack} muted={view.muted} />}
        </DeviceRow>
        <DeviceRow kind="cam" title="Camera" state={view.cam} list={lists.cam} onPick={(id) => void room.useDevice("cam", id)} onRetry={() => void room.retryDevice("cam")}>
          {mover && <CameraPill mover={mover} />}
        </DeviceRow>
      </> : <>
        {beforeJoin("mic", "Microphone")}
        {beforeJoin("cam", "Camera")}
        <p className="huddle-pop-note">{lists.mic.some(d => d.deviceId) && lists.cam.some(d => d.deviceId)
          ? "These choices apply when you join."
          : "More choices appear after you allow camera and microphone access."}</p>
      </>}
      {view && canPickSpeaker && lists.out.length > 0 && (
        <Device kind="out" title="Speaker">
          <select
            value={lists.out.some((d) => d.deviceId === out) ? out : ""}
            onChange={(e) => {
              setOut(e.target.value);
              setSpeaker(e.target.value);
            }}
            aria-label="Speaker"
          >
            {!lists.out.some((d) => d.deviceId === "default") && <option value="">The system's speaker</option>}
            {lists.out.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId === "default" ? "" : d.deviceId}>
                {deviceName(d, i)}
              </option>
            ))}
          </select>
        </Device>
      )}
    </motion.div>
  );
}

const ICONS = { mic: [MicGlyph, MicOffGlyph], cam: [CamGlyph, CamOffGlyph], out: [SpeakerGlyph, SpeakerGlyph] };

/** One device: its icon, what it is and which one it is, the whole row opening the choice. What it can do, or what is
 * wrong with it, stands under its name. */
function Device({ kind, title, state = "on", tone, children, under }: {
  kind: DeviceKind | "out"; title: string; state?: DeviceState["state"]; tone?: "bad" | "warn"; children: React.ReactNode; under?: React.ReactNode;
}) {
  const Icon = ICONS[kind][state === "on" ? 0 : 1];
  return (
    <div className={`huddle-device${tone ? ` is-${tone}` : ""}`} data-device={kind} data-state={state}>
      <div className="huddle-device-row">
        {children}
        <span className="huddle-device-icon"><Icon /></span>
        <span className="huddle-device-title">{title}</span>
        <span className="huddle-device-open"><ChevronGlyph /></span>
      </div>
      {under}
    </div>
  );
}

const SAYS: Record<Exclude<DeviceState["state"], "on">, string> = { off: "Off", blocked: "Blocked", none: "None found", busy: "In use by another app", unavailable: "Unavailable", error: "Not working" };

export function DeviceRow({ kind, title, state, list, onPick, onRetry, children }: { kind: DeviceKind; title: string; state: DeviceState; list: Input[]; onPick(id: string): void; onRetry(): void; children?: React.ReactNode }) {
  const what = kind === "mic" ? "microphone" : "camera";
  const usable = list.filter((d) => d.deviceId);
  const current = state.state === "on" && usable.some((d) => d.deviceId === state.deviceId) ? state.deviceId : "";
  return (
    <Device kind={kind} title={title} state={state.state} tone={!trouble(state) ? undefined : kind === "mic" ? "bad" : "warn"} under={<>
      {children}
      {state.message && <p className="huddle-pop-note" role={state.state === "on" ? "status" : undefined}>{state.message}</p>}
      {state.state !== "on" && state.state !== "unavailable" && (
        <button className="f-pill is-accent" onClick={onRetry} data-device-retry={kind}>
          {state.state === "off" ? `Turn the ${what} on` : state.state === "blocked" ? `Allow the ${what}` : "Ask again"}
        </button>
      )}
    </>}>
      {usable.length > 0 ? (
        <select value={current} onChange={(e) => e.target.value && onPick(e.target.value)} aria-label={title}>
          {!current && <option value="">{state.state === "on" ? state.label || `This ${what}` : `${SAYS[state.state]} · choose another`}</option>}
          {usable.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {deviceName(d, i)}
            </option>
          ))}
        </select>
      ) : <span className="huddle-device-value">{state.state === "on" ? state.label || `This ${what}` : SAYS[state.state]}</span>}
    </Device>
  );
}

/** the microphone's level, while the picker is open (so you can see it hears you) */
function Level({ track, muted }: { track: MediaStreamTrack; muted: boolean }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (typeof AudioContext === "undefined") return;
    const ac = new AudioContext();
    const src = ac.createMediaStreamSource(new MediaStream([track]));
    const an = ac.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let raf = 0;
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, (peak / 128) * 2.2)})`;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      src.disconnect();
      void ac.close();
    };
  }, [track]);
  return (
    <span className={`huddle-level${muted ? " is-muted" : ""}`} aria-label={muted ? "Muted" : "Microphone level"} data-tip={muted ? "Muted: the room doesn't hear you" : undefined}>
      <span ref={bar} />
    </span>
  );
}

export function SettingsGear() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 2h4l.7 2.6 2 .9 2.5-1.2L22 9l-2.1 1.9v2.2L22 15l-2.8 4.7-2.5-1.2-2 .9L14 22h-4l-.7-2.6-2-.9-2.5 1.2L2 15l2.1-1.9v-2.2L2 9l2.8-4.7 2.5 1.2 2-.9Z" />
      <circle cx="12" cy="12" r="3.5" />
    </svg>
  );
}
