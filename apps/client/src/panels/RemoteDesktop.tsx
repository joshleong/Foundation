/**
 * A computer on the company tailnet, its screen in a section (2026-12-05, Josh: "remote connect to our tailnet in
 * foundation … so that a remote desktop can be viewed in a Foundation Section and logged into"). The VM button's
 * fourth choice, beside Docker, Kiri and QEMU.
 *
 * Setup lists what Tailscale on the server's computer sees (GET /api/tailnet/peers); a person picks one, and the
 * server keeps which (tailnet.ts). Connect opens the screen through Foundation (DesktopScreen remote: noVNC in a
 * frame, relayed by /remotes/:board/:panel/vnc), and the screen's own sign-in is asked for on the card
 * (RemoteSignIn). Only at the server's computer: from anywhere else the card says so.
 */
import { useEffect, useRef, useState } from "react";
import type { RemoteDesktopState } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { api } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import { toggleFullscreen } from "../lib/cardUse";
import { ErrorCard } from "../components/ErrorCard";
import { DesktopGlyph } from "../shell/glyphs";
import { DesktopScreen } from "./MachineViewDesktop";
import { useOnScreen } from "./PanelView";
import { SETUP_POINTER } from "../settings/remoteSetup";
import { atServer, readScreens, SCREEN_DOT, SCREEN_LABEL, type ScreenChecks } from "../settings/remoteScreens";
import "./local-vm.css";
import "./remote-desktop.css";

export interface TailnetPeer { id: string; name: string; dns: string; os: string; online: boolean }
export interface Tailnet { available: boolean; note: string; tailnet?: string; self?: { name: string; dns: string }; peers: TailnetPeer[] }

const board = () => encodeURIComponent(activeBoard()?.boardId ?? "company");
const path = (id: string) => `/api/boards/${board()}/remotes/${encodeURIComponent(id)}`;

/** how to let a computer's screen be shared, by its OS */
export function shareHelp(os: string): string {
  const o = os.toLowerCase();
  if (o.includes("mac")) return "On the Mac: System Settings → General → Sharing → Screen Sharing on. Sign in here with that Mac's own user (its short name) and login password.";
  if (o.includes("windows")) return "Windows shares its screen over RDP, not VNC: install a VNC server on it (TightVNC or UltraVNC) and set its password.";
  return "Start a VNC server on it (x11vnc, wayvnc or TigerVNC) on port 5900.";
}

function OsMark({ os }: { os: string }) {
  const o = os.toLowerCase();
  return <span className="remote-os">{o.includes("mac") ? "macOS" : o.includes("windows") ? "Windows" : o.includes("linux") ? "Linux" : os}</span>;
}

/** the list of tailnet computers to pick from: shared with its specimen on #/design */
export function RemotePickerView({ net, screens, busy, error, viewer, away, onPick, onLook }: { net?: Tailnet; screens?: ScreenChecks; busy?: boolean; error?: string; viewer?: boolean; away?: boolean; onPick?: (peer: TailnetPeer, port: number) => void; onLook?: () => void }) {
  const [port, setPort] = useState(5900);
  const [chosen, setChosen] = useState<string>();
  const peer = net?.peers.find((p) => p.id === chosen);
  const check = (id: string) => screens?.peers[id];
  return (
    <form className="vm-setup remote-pick" onPointerDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (peer) onPick?.(peer, port); }}>
      <div className="vm-intro">
        <DesktopGlyph size={32} />
        <div>
          <div className="f-eyebrow">On the tailnet{net?.tailnet ? ` · ${net.tailnet}` : ""}</div>
          <h3>Another computer's screen</h3>
          <p>Pick a computer on the company tailnet. Its own desktop opens in this section, and you sign in as its user.</p>
        </div>
      </div>
      {away ? (
        <div className="vm-host"><span className="f-dot is-warn" />A tailnet computer's screen opens only at the computer this server runs on.</div>
      ) : (
        <>
          {net && (
            <div className="vm-host">
              <span className={`f-dot ${net.available ? "is-ok" : "is-warn"}`} />
              {net.note}
              {!net.available && <> <a href="https://tailscale.com/download" target="_blank" rel="noreferrer">Get Tailscale</a></>}
            </div>
          )}
          <fieldset disabled={busy || viewer}>
            <div className="remote-peers" role="radiogroup" aria-label="Tailnet computers">
              {!net && <div className="vm-note">Asking Tailscale…</div>}
              {net?.peers.map((p) => (
                <label key={p.id} data-screen={check(p.id)?.state} className={`remote-peer${chosen === p.id ? " is-chosen" : ""}${p.online ? "" : " is-offline"}`}>
                  <input type="radio" name="peer" value={p.id} checked={chosen === p.id} onChange={() => setChosen(p.id)} aria-label={p.name} />
                  <span className={`f-dot ${check(p.id) ? SCREEN_DOT[check(p.id)!.state] : p.online ? "is-ok" : ""}`} />
                  <span className="remote-peer-words">
                    <span className="remote-peer-name">{p.name}</span>
                    <span className="remote-peer-dns">{p.dns}</span>
                  </span>
                  <OsMark os={p.os} />
                  <span className="remote-peer-state">{check(p.id) ? SCREEN_LABEL[check(p.id)!.state] : p.online ? (screens ? "Online" : "Checking…") : "Offline"}</span>
                </label>
              ))}
            </div>
            {peer && <div className="vm-note">{check(peer.id)?.state === "ready" ? `${check(peer.id)!.note} It asks for its own sign-in.` : check(peer.id) ? `${check(peer.id)!.note} ${shareHelp(peer.os)}` : shareHelp(peer.os)}</div>}
            <div className="vm-note">{SETUP_POINTER}</div>
            <div className="remote-row">
              <label className="remote-port">Screen port<input aria-label="VNC port" type="number" min={5900} max={5999} value={port} onChange={(e) => setPort(Number(e.target.value))} /></label>
              <button type="button" className="f-pill" onClick={onLook}>Look again</button>
              {!viewer && <button type="submit" className="f-pill is-accent" disabled={!peer || busy}>Show it here</button>}
            </div>
          </fieldset>
        </>
      )}
      {viewer && <p className="vm-note">View only: an editor picks and opens a tailnet computer.</p>}
      {error && <ErrorCard message={error} />}
    </form>
  );
}

function RemotePicker({ panel }: { panel: PanelMeta }) {
  const viewer = useUi().role === "viewer";
  const requestId = useRef(crypto.randomUUID());
  const [net, setNet] = useState<Tailnet>();
  const [screens, setScreens] = useState<ScreenChecks>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const away = !atServer();
  const look = () => {
    if (away || viewer) return;
    setError(undefined);
    setScreens(undefined);
    api<Tailnet>("/api/tailnet/peers").then(setNet, (e: Error) => setError(e.message));
    // which ones can be opened yet: a knock on each one's screen port, a moment later than the list
    readScreens().then(setScreens, () => undefined);
  };
  useEffect(look, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = async (peer: TailnetPeer, port: number) => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`${path(panel.id)}/configure`, { method: "POST", json: { peer: peer.id, port, request_id: requestId.current } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return <RemotePickerView net={net} screens={screens} busy={busy} error={error} viewer={viewer} away={away} onLook={look} onPick={(p, port) => void pick(p, port)} />;
}

/** the card's head: which computer, and what Tailscale says about it. Shared with #/design */
export function RemoteStatusView({ remote, connected, busy, viewer, away, confirm, onConnect, onDisconnect, onForget, onFull }: { remote: RemoteDesktopState; connected?: boolean; busy?: boolean; viewer?: boolean; away?: boolean; confirm?: boolean; onConnect?: () => void; onDisconnect?: () => void; onForget?: () => void; onFull?: () => void }) {
  const dot = remote.state === "online" ? "is-ok" : remote.state === "offline" ? "" : "is-bad";
  return (
    <div className="vm-status remote-status" onPointerDown={(e) => e.stopPropagation()}>
      <div className="vm-heading">
        <DesktopGlyph size={19} />
        <strong>{remote.name}</strong>
        <span className="vm-state"><span className={`f-dot ${dot}`} />{connected ? "connected" : remote.state}</span>
      </div>
      <div className="vm-facts">
        <span>Tailnet · VNC</span>
        <OsMark os={remote.os} />
        <span>{remote.dns}</span>
        <span>Port {remote.port}</span>
      </div>
      {remote.detail && <div className="vm-note">{remote.detail}</div>}
      {!viewer && !away && (
        <div className="vm-actions">
          {!connected && <button className="f-pill is-accent" disabled={busy || remote.state !== "online"} onClick={onConnect}>Connect</button>}
          {connected && <button className="f-pill" onClick={onDisconnect}>Disconnect</button>}
          {connected && <button className="f-pill" onClick={onFull}>Full screen</button>}
          {!connected && <button className="f-pill" disabled={busy} onClick={onForget}>{confirm ? "Confirm: forget this computer" : "Forget…"}</button>}
        </div>
      )}
    </div>
  );
}

function ConfiguredRemote({ panel }: { panel: PanelMeta }) {
  const host = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(host, 0.25);
  const viewer = useUi().role === "viewer";
  const away = !atServer();
  const [remote, setRemote] = useState(panel.remote!);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const [keys, setKeys] = useState(false);
  useEffect(() => setRemote(panel.remote!), [panel.remote]);
  // what Tailscale says, while someone looks at it (not while the screen is open: the screen says)
  useEffect(() => {
    if (!onScreen || viewer || away || connected) return;
    let active = true;
    const read = () => api<{ remote: RemoteDesktopState }>(path(panel.id)).then((r) => active && setRemote(r.remote), (e: Error) => active && setError(e.message));
    void read();
    const t = setInterval(() => void read(), 15000);
    return () => { active = false; clearInterval(t); };
  }, [panel.id, onScreen, viewer, away, connected]);
  // leaving the screen (off it, or far away) closes the connection
  useEffect(() => { if (!onScreen) setConnected(false); }, [onScreen]);
  const forget = async () => {
    if (!confirm) return setConfirm(true);
    setBusy(true);
    try {
      await api(`${path(panel.id)}/forget`, { method: "POST", json: { confirm: true } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  return (
    <div ref={host} className="machine-body vm-body remote-body">
      <RemoteStatusView remote={remote} connected={connected} busy={busy} viewer={viewer} away={away} confirm={confirm} onConnect={() => { setError(undefined); setConnected(true); }} onDisconnect={() => setConnected(false)} onForget={() => void forget()} onFull={() => void toggleFullscreen(panel.id)} />
      {error && <ErrorCard message={error} />}
      {connected && onScreen ? (
        <DesktopScreen remote panelId={panel.id} name={remote.name} viewer={false} onKeys={setKeys} onFull={() => void toggleFullscreen(panel.id)}>
          {keys && <span className="vm-note">Keys go to {remote.name} · Esc Esc to leave</span>}
        </DesktopScreen>
      ) : (
        <div className="vm-rest">
          <DesktopGlyph size={32} />
          <h3>{viewer ? "A tailnet computer on this board" : away ? "Open it at the server's computer" : remote.state === "online" ? `${remote.name} is ready` : `${remote.name} is ${remote.state}`}</h3>
          <p>{viewer ? "An editor at the server's computer opens its screen. You see that it's here." : away ? "A tailnet computer's screen opens only at the computer this Foundation server runs on." : remote.state === "online" ? "Connect opens its screen here. It asks for its own sign-in; Foundation doesn't keep it." : `${shareHelp(remote.os)} ${SETUP_POINTER}`}</p>
        </div>
      )}
    </div>
  );
}

export function RemoteDesktop({ panel }: { panel: PanelMeta }) {
  const caps = useCapabilities();
  if (!caps.local.remotes) {
    return (
      <div className="vm-setup" onPointerDown={(e) => e.stopPropagation()}>
        <div className="vm-intro">
          <DesktopGlyph size={32} />
          <div>
            <div className="f-eyebrow">Hosted server</div>
            <h3>Remote desktops are turned off</h3>
            <p>A tailnet computer's screen is opened from a Foundation server on a local computer, and is turned off on a hosted one.</p>
          </div>
        </div>
      </div>
    );
  }
  return panel.remote ? <ConfiguredRemote panel={panel} /> : <RemotePicker panel={panel} />;
}
