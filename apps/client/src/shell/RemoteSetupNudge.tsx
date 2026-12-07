/**
 * Asking the person at a computer to let it be opened from the tailnet (2026-12-06, Josh: "see if we can connect to
 * remote desktop on all of my machines, or at least prompt them to set it up when we get the chance").
 *
 * Once a while after Foundation opens, at the server's computer, the server knocks on this computer's own screen port
 * on its tailnet address (GET /api/tailnet/screens). If Tailscale is on but nothing shares the screen, a quiet card
 * in the corner says so: Set it up opens Settings → Remote; Not now asks again in a week. It never turns anything on.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useCapabilities } from "../lib/capabilities";
import { goSettings } from "../lib/place";
import { thisOs, type RemoteOs } from "../settings/remoteSetup";
import { atServer, needsSetup, readScreens, snooze, snoozed, type ScreenCheck } from "../settings/remoteScreens";

/** how long after opening to look: out of the way of what the person opened Foundation for */
const LOOK_AFTER_MS = 20_000;
/** what to call this computer in a sentence */
const NOUN: Record<RemoteOs, string> = { mac: "Mac", windows: "PC", linux: "computer" };

/** the card itself: shared with its specimen on #/design */
export function RemoteSetupNudgeView({ check, label, onSetUp, onLater }: { check: ScreenCheck; label: string; onSetUp?: () => void; onLater?: () => void }) {
  return (
    <div className="remote-nudge f-glass" role="region" aria-label="Remote desktop set-up">
      <span className="f-dot is-warn" />
      <div className="remote-nudge-words">
        <b>This {label} can't be opened from your tailnet yet</b>
        <span>{check.state === "rdp" ? "Remote Desktop is on; a Tailnet · Remote card needs VNC." : "Share its screen so a Tailnet · Remote card can open it."}</span>
      </div>
      <button type="button" className="f-pill is-accent" onClick={onSetUp}>Set it up</button>
      <button type="button" className="f-pill" onClick={onLater}>Not now</button>
    </div>
  );
}

export function RemoteSetupNudge() {
  const caps = useCapabilities();
  const [check, setCheck] = useState<ScreenCheck>();
  const on = caps.local.remotes && atServer();
  useEffect(() => {
    if (!on || snoozed()) return;
    let live = true;
    const t = setTimeout(() => {
      readScreens().then((r) => live && r.available && needsSetup(r.self) && !snoozed() && setCheck(r.self), () => undefined);
    }, LOOK_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [on]);
  const label = NOUN[thisOs(navigator.userAgent, navigator.platform)];
  const later = () => {
    snooze();
    setCheck(undefined);
  };
  return (
    <AnimatePresence>
      {check && (
        <motion.div
          key="remote-nudge"
          className="remote-nudge-slot"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8, transition: { duration: 0.14 } }}
          transition={{ type: "spring", stiffness: 300, damping: 26 }}
        >
          <RemoteSetupNudgeView
            check={check}
            label={label}
            onSetUp={() => {
              later();
              goSettings("remote");
            }}
            onLater={later}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
