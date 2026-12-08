/**
 * The phone-shaped simulator (`npm run sim -w @foundation/mobile`, or `?sim` on the dev server): the shell in a
 * 393 x 852 frame with an iPhone's safe areas, in a desktop browser. It fakes the phone's shape only. There is
 * no native side here, so a check is a plain fetch and no server's page opens (src/native.ts).
 */
import { isTauri } from "@tauri-apps/api/core";
import type { CSSProperties, ReactNode } from "react";
import "./sim.css";

/** iPhone 15 and 16: the screen in points, and what the status bar and the home indicator keep clear */
const PHONE = { width: 393, height: 852, safeTop: 59, safeBottom: 34 };

export function isSimulator(): boolean {
  // never inside the app itself: there the window is the phone
  return !isTauri() && (import.meta.env.MODE === "sim" || new URLSearchParams(location.search).has("sim"));
}

export function PhoneFrame({ children }: { children: ReactNode }) {
  const screen: CSSProperties = {
    width: PHONE.width,
    height: PHONE.height,
    // the shell reads these in place of env(safe-area-inset-*), which is 0 in a desktop browser
    ["--safe-top" as string]: `${PHONE.safeTop}px`,
    ["--safe-bottom" as string]: `${PHONE.safeBottom}px`,
  };
  return (
    <div className="sim">
      <div className="sim-screen" style={screen}>
        {children}
        <div className="sim-island" aria-hidden />
        <div className="sim-home" aria-hidden />
      </div>
      <p className="sim-note">Simulator: the phone's shape only. Nothing opens a server's page here.</p>
    </div>
  );
}
