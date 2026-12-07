/**
 * Settings → Remote: how to set up the computer you're on so a Tailnet · Remote card can show its screen. The
 * steps are in remoteSetup.ts; this draws them for the OS this browser says it runs on, with the others a press
 * away. Above them, at the server's computer, "Your tailnet" says which computers can be opened now (the server
 * knocks on each one's screen port: remoteScreens.ts). Nothing here changes a computer.
 */
import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Group, Row, Seg } from "./SettingsSpace";
import { REMOTE_OSES, SETUP, thisOs, type RemoteOs, type SetupStep } from "./remoteSetup";
import { atServer, readScreens, SCREEN_DOT, SCREEN_LABEL, type ScreenCheck, type ScreenChecks } from "./remoteScreens";
import { api } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import type { Tailnet } from "../panels/RemoteDesktop";
import "../panels/remote-desktop.css";

const inDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function StepLink({ link }: { link: NonNullable<SetupStep["link"]> }) {
  return (
    <a
      className="f-pill"
      href={link.url}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        if (!inDesktop) return;
        e.preventDefault();
        void openUrl(link.url);
      }}
    >
      {link.label} ↗
    </a>
  );
}

/** the steps for one OS: shared with its specimen on #/design */
export function RemoteSetupView({ os, here, onOs }: { os: RemoteOs; here?: RemoteOs; onOs?: (os: RemoteOs) => void }) {
  const label = REMOTE_OSES.find((o) => o.id === os)!.label;
  return (
    <Group
      title={here === os ? `Share this ${label}'s screen` : `Share a ${label}'s screen`}
      note="On the computer to be opened. Then, at the Foundation server's computer, a Tailnet · Remote card (the VM button's fourth choice) lists it, and Connect shows its screen in the section."
    >
      <Row name="This computer" detail={here ? `This looks like a ${REMOTE_OSES.find((o) => o.id === here)!.label}.` : undefined}>
        <Seg label="Which computer" value={os} options={REMOTE_OSES} onChange={(v) => onOs?.(v)} />
      </Row>
      {SETUP[os].map((s, i) => (
        <Row key={s.title} name={`${i + 1} · ${s.title}`} detail={s.detail}>
          {s.link && <StepLink link={s.link} />}
        </Row>
      ))}
    </Group>
  );
}

function ScreenMark({ check }: { check?: ScreenCheck }) {
  return (
    <span className="remote-screen-mark" data-screen={check?.state ?? "checking"}>
      <span className={`f-dot ${check ? SCREEN_DOT[check.state] : ""}`} />
      {check ? SCREEN_LABEL[check.state] : "Checking…"}
    </span>
  );
}

/** which tailnet computers can be opened now, this one first: shared with its specimen on #/design */
export function RemoteTailnetView({ net, screens, error, onLook }: { net?: Tailnet; screens?: ScreenChecks; error?: string; onLook?: () => void }) {
  const ready = net ? net.peers.filter((p) => screens?.peers[p.id]?.state === "ready").length : 0;
  const note = error ?? (!net ? "Asking Tailscale…" : !net.available ? net.note : screens ? `${ready} of ${net.peers.length} other computers can be opened from a Tailnet · Remote card now.` : net.note);
  return (
    <Group title="Your tailnet" note={note}>
      {net?.available && (
        <>
          <Row name={`This computer${net.self ? ` · ${net.self.name}` : ""}`} detail={screens?.self?.note}>
            <ScreenMark check={screens?.self} />
          </Row>
          {net.peers.map((p) => (
            <Row key={p.id} name={p.name} detail={screens?.peers[p.id]?.note ?? p.dns}>
              <ScreenMark check={screens?.peers[p.id] ?? (p.online ? undefined : { state: "offline", note: "" })} />
            </Row>
          ))}
        </>
      )}
      <Row name="Look again" detail="After turning sharing on at a computer, check it here.">
        <button type="button" className="f-pill" onClick={onLook} disabled={!onLook}>Look again</button>
      </Row>
    </Group>
  );
}

function RemoteTailnet() {
  const [net, setNet] = useState<Tailnet>();
  const [screens, setScreens] = useState<ScreenChecks>();
  const [error, setError] = useState<string>();
  const look = () => {
    setError(undefined);
    setScreens(undefined);
    api<Tailnet>("/api/tailnet/peers").then(setNet, (e: Error) => setError(e.message));
    readScreens().then(setScreens, (e: Error) => setError(e.message));
  };
  useEffect(look, []);
  return <RemoteTailnetView net={net} screens={screens} error={error} onLook={look} />;
}

export function RemoteSetupTab() {
  const here = thisOs(navigator.userAgent, navigator.platform);
  const [os, setOs] = useState<RemoteOs>(here);
  const caps = useCapabilities();
  return (
    <div className="set-page" data-remote-setup>
      {caps.local.remotes && atServer() && <RemoteTailnet />}
      <RemoteSetupView os={os} here={here} onOs={setOs} />
    </div>
  );
}
