/**
 * Putting a JetKVM on the company tailnet (2026-12-11, Josh: "use just tailscale and jetkvm to do the remoting"). Read
 * in Settings → Remote. The steps are the JetKVM's own (jetkvm.com/docs/networking/tailscale and /using-jetkvm/password).
 *
 * The other side is the JetKVM card (panels/RemoteDesktop.tsx, server tailnet.ts): it lists the JetKVMs Tailscale sees
 * and opens one's own page in a window of its own.
 */
export interface SetupStep {
  title: string;
  detail: string;
  /** a page to open for this step (https only) */
  link?: { label: string; url: string };
}

export const KVM_SETUP: SetupStep[] = [
  { title: "Plug it in", detail: "Its HDMI and USB go to the computer you want to control, and its network cable to the office network. Its little screen shows its address." },
  { title: "Give it a password", detail: "Open that address in a browser on the same network. In Settings → Access, turn on Enable Password. Without one, anyone on that network who knows its address can control the computer." },
  { title: "Join the company tailnet", detail: "On its page: Settings → Tailscale → Enable Tailscale, then open the login link and sign in with the company account. It needs JetKVM 0.5.12 or newer.", link: { label: "JetKVM's guide", url: "https://jetkvm.com/docs/networking/tailscale" } },
  { title: "Put this computer on it too", detail: "Foundation finds the JetKVM through Tailscale on the computer its server runs on, signed in to the same tailnet.", link: { label: "Get Tailscale", url: "https://tailscale.com/download" } },
];

/** the line on a JetKVM card that points at this page */
export const SETUP_POINTER = "Setting one up? The steps are in Settings → Services → JetKVM.";

/** the tailnet doors answer only at the server's computer (network.ts) */
export const atServer = () => typeof window !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);
