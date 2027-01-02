/**
 * Settings → Remote: the JetKVMs on the company tailnet, as the server finds them (at its computer only), and the
 * steps that put one there (remoteSetup.ts). Nothing here changes a computer or a JetKVM.
 */
import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Group, Row } from "./SettingsSpace";
import { atServer, KVM_SETUP, type SetupStep } from "./remoteSetup";
import { useUi } from "../state/ui";
import { useCapabilities } from "../lib/capabilities";
import { listKvms, kvmsOf, KvmMark, type Tailnet } from "../panels/RemoteDesktop";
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

/** the steps: shared with its specimen on #/design */
export function RemoteSetupView() {
  return (
    <Group heading="Set up a JetKVM" note="Then a section's VM button → JetKVM lists it, and Open shows the computer's screen in a window of its own.">
      {KVM_SETUP.map((s, i) => (
        <Row key={s.title} name={`${i + 1} · ${s.title}`} detail={s.detail}>
          {s.link && <StepLink link={s.link} />}
        </Row>
      ))}
    </Group>
  );
}

/** the JetKVMs on the tailnet now: shared with its specimen on #/design */
export function RemoteKvmsView({ net, error, onLook }: { net?: Tailnet; error?: string; onLook?: () => void }) {
  return (
    <Group heading="Your JetKVMs" note={error ?? (net ? net.note : "Asking Tailscale…")}>
      {kvmsOf(net).map((p) => (
        <Row key={p.id} name={p.name} detail={p.dns}>
          <KvmMark peer={p} />
        </Row>
      ))}
      <Row name="Look again" detail="After one joins the tailnet, check for it here.">
        <button type="button" className="f-pill" onClick={onLook} disabled={!onLook}>Look again</button>
      </Row>
    </Group>
  );
}

function RemoteKvms() {
  const [net, setNet] = useState<Tailnet>();
  const [error, setError] = useState<string>();
  const look = () => {
    setError(undefined);
    setNet(undefined);
    listKvms().then(setNet, (e: Error) => setError(e.message));
  };
  useEffect(look, []);
  return <RemoteKvmsView net={net} error={error} onLook={look} />;
}

export function RemoteSetupTab() {
  const caps = useCapabilities();
  const viewer = useUi().role === "viewer";
  return (
    <div className="set-page" data-remote-setup>
      {!viewer && caps.local.remotes && atServer() && <RemoteKvms />}
      <RemoteSetupView />
    </div>
  );
}
