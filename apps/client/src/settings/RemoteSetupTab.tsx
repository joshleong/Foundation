/**
 * Settings → Remote: how to set up the computer you're on so a Tailnet · Remote card can show its screen. The
 * steps are in remoteSetup.ts; this draws them for the OS this browser says it runs on, with the others a press
 * away. Nothing here reads or changes the computer.
 */
import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Group, Row, Seg } from "./SettingsSpace";
import { REMOTE_OSES, SETUP, thisOs, type RemoteOs, type SetupStep } from "./remoteSetup";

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

export function RemoteSetupTab() {
  const here = thisOs(navigator.userAgent, navigator.platform);
  const [os, setOs] = useState<RemoteOs>(here);
  return (
    <div className="set-page" data-remote-setup>
      <RemoteSetupView os={os} here={here} onOs={setOs} />
    </div>
  );
}
