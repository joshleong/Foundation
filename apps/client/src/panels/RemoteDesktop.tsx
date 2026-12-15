/**
 * A JetKVM on the company tailnet, as a card (2026-12-11, Josh: "use just tailscale and jetkvm to do the remoting"; it
 * replaces the VNC screens of 2026-12-05). The VM button's fourth choice, beside Docker, Kiri and QEMU.
 *
 * Setup lists the JetKVMs Tailscale on the server's computer sees (the board’s JetKVM list); a person picks one, and
 * the server keeps which (tailnet.ts). Open asks the server for its address and opens its own page in a window of its
 * own: a JetKVM refuses to be shown inside another page, and its password is typed there, never here. Only at the
 * server's computer: from anywhere else the card says so.
 */
import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { RemoteDesktopState } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { api } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import { ErrorCard } from "../components/ErrorCard";
import { DesktopGlyph } from "../shell/glyphs";
import { useOnScreen } from "./PanelView";
import { atServer, SETUP_POINTER } from "../settings/remoteSetup";
import "./local-vm.css";
import "./remote-desktop.css";

export interface TailnetPeer { id: string; name: string; dns: string; os: string; online: boolean; kvm?: { setUp: boolean; sku?: string } }
export interface Tailnet { available: boolean; note: string; tailnet?: string; self?: { name: string; dns: string }; peers: TailnetPeer[] }

const inDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const board = () => encodeURIComponent(activeBoard()?.boardId ?? "company");
export const listKvms = () => api<Tailnet>(`/api/boards/${board()}/remotes/jetkvm/peers`);
const path = (id: string) => `/api/boards/${board()}/remotes/${encodeURIComponent(id)}`;

export const kvmsOf = (net?: Tailnet) => (net?.peers ?? []).filter((p) => p.kvm);

/** whether a JetKVM has been set up: shared with Settings → Remote */
export function KvmMark({ peer }: { peer: TailnetPeer }) {
  return <span className="remote-mark"><span className={`f-dot ${peer.kvm?.setUp ? "is-ok" : "is-warn"}`} />{peer.kvm?.setUp ? "Ready" : "Not set up"}</span>;
}

/** the JetKVMs to pick from: shared with its specimen on #/design */
export function RemotePickerView({ net, busy, error, viewer, away, onPick, onLook }: { net?: Tailnet; busy?: boolean; error?: string; viewer?: boolean; away?: boolean; onPick?: (peer: TailnetPeer) => void; onLook?: () => void }) {
  const [chosen, setChosen] = useState<string>();
  const kvms = kvmsOf(net);
  // one JetKVM is the one
  const peer = kvms.find((p) => p.id === chosen) ?? (kvms.length === 1 ? kvms[0] : undefined);
  return (
    <form className="vm-setup remote-pick" onPointerDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (peer) onPick?.(peer); }}>
      <div className="vm-intro">
        <DesktopGlyph size={32} />
        <div>
          <div className="f-eyebrow">On the tailnet{net?.tailnet ? ` · ${net.tailnet}` : ""}</div>
          <h3>A computer through its JetKVM</h3>
          <p>Pick a JetKVM on the company tailnet. Open shows its computer's screen in a window of its own, even before that computer has started.</p>
        </div>
      </div>
      {away ? (
        <div className="vm-host"><span className="f-dot is-warn" />A tailnet JetKVM opens only at the computer this server runs on.</div>
      ) : viewer ? null : (
        <>
          <div className="vm-host">
            <span className={`f-dot ${!net ? "" : kvms.length ? "is-ok" : "is-warn"}`} />
            <span>{net ? net.note : "Asking Tailscale…"}</span>
          </div>
          <fieldset disabled={busy}>
            {kvms.length > 0 && (
              <div className="remote-peers" role="radiogroup" aria-label="JetKVMs on the tailnet">
                {kvms.map((p) => (
                  <label key={p.id} className={`remote-peer${peer?.id === p.id ? " is-chosen" : ""}`}>
                    <input type="radio" name="peer" value={p.id} checked={peer?.id === p.id} onChange={() => setChosen(p.id)} aria-label={p.name} />
                    <span className="remote-peer-words">
                      <span className="remote-peer-name">{p.name}</span>
                      <span className="remote-peer-dns">{p.dns}</span>
                    </span>
                    <KvmMark peer={p} />
                  </label>
                ))}
              </div>
            )}
            <div className="vm-note">{SETUP_POINTER}</div>
            <div className="remote-row">
              <button type="button" className="f-pill" onClick={onLook} disabled={!net}>Look again</button>
              <button type="submit" className="f-pill is-accent" disabled={!peer || busy}>Use this one</button>
            </div>
          </fieldset>
        </>
      )}
      {viewer && <p className="vm-note">View only: an editor picks and opens a JetKVM.</p>}
      {error && <ErrorCard message={error} />}
    </form>
  );
}

function RemotePicker({ panel }: { panel: PanelMeta }) {
  const viewer = useUi().role === "viewer";
  const requestId = useRef(crypto.randomUUID());
  const [net, setNet] = useState<Tailnet>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const away = !atServer();
  const look = () => {
    if (away || viewer) return;
    setError(undefined);
    setNet(undefined);
    listKvms().then(setNet, (e: Error) => setError(e.message));
  };
  useEffect(look, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = async (peer: TailnetPeer) => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`${path(panel.id)}/configure`, { method: "POST", json: { peer: peer.id, request_id: requestId.current } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return <RemotePickerView net={net} busy={busy} error={error} viewer={viewer} away={away} onLook={look} onPick={(p) => void pick(p)} />;
}

/** the picked JetKVM, and the press that opens it: shared with #/design */
export function RemoteStatusView({ remote, busy, viewer, away, confirm, onOpen, onForget }: { remote: RemoteDesktopState; busy?: boolean; viewer?: boolean; away?: boolean; confirm?: boolean; onOpen?: () => void; onForget?: () => void }) {
  const online = remote.state === "online";
  const dot = online ? "is-ok" : remote.state === "offline" ? "" : "is-bad";
  const words = viewer
    ? "An editor at the server's computer opens it."
    : away
      ? "It opens only at the computer this Foundation server runs on."
      : remote.detail ?? (online
        ? remote.setUp === false
          ? "It isn't set up yet. Open it and choose its password."
          : "Open shows its computer's screen in a window of its own. Its password is typed there."
        : "Check that it's plugged in and on the network.");
  return (
    <div className="vm-rest remote-card" onPointerDown={(e) => e.stopPropagation()}>
      <DesktopGlyph size={32} />
      <h3>{remote.name}</h3>
      <div className="remote-facts">
        <span className="remote-mark"><span className={`f-dot ${dot}`} />{online ? "Online" : remote.state === "offline" ? "Offline" : remote.state === "gone" ? "Not on the tailnet" : "Not answering"}</span>
        <span className="remote-peer-dns">{remote.dns}</span>
      </div>
      <p>{words}</p>
      {!viewer && !away && (
        <div className="remote-row">
          <button type="button" className="f-pill is-accent" disabled={busy || !online} onClick={onOpen}>Open ↗</button>
          <button type="button" className="f-pill" disabled={busy} onClick={onForget}>{confirm ? "Confirm: forget this JetKVM" : "Forget…"}</button>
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setRemote(panel.remote!), [panel.remote]);
  // what Tailscale and the JetKVM say, while someone looks at it
  useEffect(() => {
    if (!onScreen || viewer || away) return;
    let active = true;
    const read = () => api<{ remote: RemoteDesktopState }>(path(panel.id)).then((r) => active && setRemote(r.remote), (e: Error) => active && setError(e.message));
    void read();
    const t = setInterval(() => void read(), 15000);
    return () => { active = false; clearInterval(t); };
  }, [panel.id, onScreen, viewer, away]);
  const act = async (what: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await what();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };
  const open = () => {
    // a browser gets its tab in this press, so it isn't blocked while the server is asked
    const tab = inDesktop ? null : window.open("", "_blank");
    if (tab) tab.opener = null;
    void act(async () => {
      try {
        const { url } = await api<{ url: string }>(`${path(panel.id)}/open`, { method: "POST", json: {} });
        if (inDesktop) await openUrl(url);
        else if (tab) tab.location.href = url;
        else throw new Error("Your browser blocked the new window. Allow pop-ups for Foundation, then press Open again.");
      } catch (e) {
        tab?.close();
        throw e;
      }
    });
  };
  const forget = () => {
    if (!confirm) return setConfirm(true);
    void act(async () => void (await api(`${path(panel.id)}/forget`, { method: "POST", json: { confirm: true } })));
  };
  return (
    <div ref={host} className="machine-body vm-body remote-body">
      <RemoteStatusView remote={remote} busy={busy} viewer={viewer} away={away} confirm={confirm} onOpen={open} onForget={forget} />
      {error && <ErrorCard message={error} />}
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
            <h3>JetKVMs are turned off</h3>
            <p>A tailnet JetKVM is opened from a Foundation server on a local computer, and is turned off on a hosted one.</p>
          </div>
        </div>
      </div>
    );
  }
  return panel.remote ? <ConfiguredRemote panel={panel} /> : <RemotePicker panel={panel} />;
}
