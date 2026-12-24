import { useEffect, useRef, useState } from "react";
import { deviceName, listDevices, openOne } from "../lib/media";
import type { TakeInputs } from "./take";
import { insetSizes, positions, type InsetSize, type Position } from "./videoLayout";

type Preview =
  | { state: "off" | "opening" }
  | { state: "failed"; message: string }
  | { state: "live"; track: MediaStreamTrack };

const SEAT = "foundation.record.camera";
function savedSeat(): { position: Position; size: InsetSize } {
  try {
    const v = JSON.parse(localStorage.getItem(SEAT) ?? "{}") as { position?: string; size?: string };
    return { position: Object.keys(positions).includes(v.position ?? "") ? (v.position as Position) : "bottom-right", size: Object.keys(insetSizes).includes(v.size ?? "") ? (v.size as InsetSize) : "Medium" };
  } catch {
    return { position: "bottom-right", size: "Medium" };
  }
}

/** The preview owns one track until the person starts a take. Never open a second camera for recording.
 * Where it sits is remembered; that it was on is not: a camera opens on a press, each time. */
export function useCamera(enabled: boolean) {
  const [preview, setPreview] = useState<Preview>({ state: "off" });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [position, setPosition] = useState<Position>(() => savedSeat().position);
  const [size, setSize] = useState<InsetSize>(() => savedSeat().size);
  const owned = useRef<MediaStreamTrack | null>(null);
  const request = useRef(0);
  const view = useRef<HTMLVideoElement>(null);

  function release() {
    request.current++;
    owned.current?.stop();
    owned.current = null;
  }

  function off() {
    release();
    setPreview({ state: "off" });
  }

  useEffect(() => {
    if (!enabled) {
      off();
      return;
    }
    const hide = () => {
      if (document.hidden) off();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", off);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", off);
      release();
    };
  }, [enabled]);

  useEffect(() => {
    if (preview.state === "off") return;
    let current = true;
    const update = () => void listDevices().then(({ cam }) => {
      if (current) setDevices(cam.filter((d) => d.deviceId));
    });
    update();
    navigator.mediaDevices?.addEventListener("devicechange", update);
    return () => {
      current = false;
      navigator.mediaDevices?.removeEventListener("devicechange", update);
    };
  }, [preview]);

  useEffect(() => {
    const video = view.current;
    if (!video || preview.state !== "live") return;
    video.srcObject = new MediaStream([preview.track]);
    return () => { video.srcObject = null; };
  }, [preview]);

  useEffect(() => {
    try {
      localStorage.setItem(SEAT, JSON.stringify({ position, size }));
    } catch {
      /* a private window forgets it */
    }
  }, [position, size]);

  async function open(id?: string) {
    release();
    const ticket = request.current;
    setPreview({ state: "opening" });
    const { track, state } = await openOne("cam", id, true);
    if (ticket !== request.current) return track?.stop();
    if (!track) {
      const message = state.state === "blocked" ? "Camera blocked. Allow camera access in your browser or Windows settings, then retry." : state.message;
      return setPreview({ state: "failed", message: message ?? "No camera found." });
    }
    owned.current = track;
    // Prefer a sharper view for split recordings. Keep the negotiated mode on older cameras.
    if (track.applyConstraints) await track.applyConstraints({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }).catch(() => {});
    if (ticket !== request.current) return track.stop();
    const lost = () => {
      if (owned.current !== track) return;
      release();
      setPreview({ state: "failed", message: "Camera disconnected. Select another camera or retry." });
    };
    if (track.readyState === "ended") return lost();
    track.addEventListener("ended", lost, { once: true });
    setPreview({ state: "live", track });
  }

  const live = preview.state === "live";
  const failed = preview.state === "failed";
  const opening = preview.state === "opening";
  const selected = live ? preview.track.getSettings().deviceId : undefined;
  const controls = preview.state === "off" ? null : (
    <div className="cap-settings" role="group" aria-label="Camera">
        {opening && <span role="status" className="cap-opening">Opening camera…</span>}
        {failed && (
          <div className="cap-failed">
            <p role="alert" className="cb-said">{preview.message}</p>
            <button type="button" className="cb-act" onClick={() => void open()}>Retry</button>
            <button type="button" className="cb-act" onClick={off}>Without it</button>
          </div>
        )}
        {(live || (failed && devices.length > 0)) && (
          <div className="cap-preview">
            {live && <video ref={view} muted autoPlay playsInline aria-label="Camera preview" />}
            <div className="cap-choices">
              <select aria-label="Camera device" value={selected ?? ""} onChange={(e) => void open(e.currentTarget.value)}>
                {!devices.some((d) => d.deviceId === selected) && <option value={selected ?? ""} disabled>{live ? preview.track.label || "Default camera" : "Choose camera"}</option>}
                {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{deviceName(d, i)}</option>)}
              </select>
              {live && <select aria-label="Camera position" value={position} onChange={(e) => setPosition(e.currentTarget.value as Position)}>
                {Object.entries(positions).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>}
              {live && position !== "beside" && <select aria-label="Camera size" value={size} onChange={(e) => setSize(e.currentTarget.value as InsetSize)}>
                {Object.keys(insetSizes).map((key) => <option key={key} value={key}>{key} inset</option>)}
              </select>}
            </div>
          </div>
        )}
    </div>
  );

  /** hand the open camera to a recording; undefined when it is off */
  function take(): TakeInputs["camera"] {
    const track = owned.current;
    owned.current = null;
    off();
    return track ? { track, position, size } : undefined;
  }
  return { controls, take, off, on: live || opening, toggle: () => (live || opening || failed ? off() : void open()), ready: !opening && !failed };
}
