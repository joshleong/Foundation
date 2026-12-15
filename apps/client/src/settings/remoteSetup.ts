/**
 * Setting up a computer so Foundation can show its screen (2026-12-05, Josh: "leave instructions … to help set up
 * the PC or Mac for tailscale remote desktop when on that PC or Mac"). Read on the computer being set up, in
 * Settings → Remote: what that computer is is guessed from this browser, and the steps are a table by OS.
 *
 * The other side is the Tailnet · Remote card (panels/RemoteDesktop.tsx, server tailnet.ts): it lists the tailnet's
 * computers, opens one's VNC screen through Foundation, and asks for that computer's own sign-in.
 */

export type RemoteOs = "mac" | "windows" | "linux";

export const REMOTE_OSES: Array<{ id: RemoteOs; label: string }> = [
  { id: "mac", label: "Mac" },
  { id: "windows", label: "Windows" },
  { id: "linux", label: "Linux" },
];

export interface SetupStep {
  title: string;
  detail: string;
  /** a page to open for this step (https only: the desktop app opens nothing else) */
  link?: { label: string; url: string };
}

/** which computer this is, from its browser; a Mac unless it says otherwise (most of the company's are) */
export function thisOs(ua: string, platform = ""): RemoteOs {
  const s = `${platform} ${ua}`.toLowerCase();
  if (s.includes("win")) return "windows";
  if (s.includes("linux") && !s.includes("android")) return "linux";
  return "mac";
}

const TAILSCALE = { label: "Get Tailscale", url: "https://tailscale.com/download" };

export const SETUP: Record<RemoteOs, SetupStep[]> = {
  mac: [
    { title: "Join the company tailnet", detail: "Install Tailscale and sign in with the company account. Its menu-bar icon says Connected, and this Mac appears in the list on a Tailnet · Remote card.", link: TAILSCALE },
    { title: "Turn on Screen Sharing", detail: "System Settings → General → Sharing → Screen Sharing on. Not Remote Management: the two can't both be on." },
    { title: "Say who may sign in", detail: "Press ⓘ beside Screen Sharing. Under Allow access for, choose All users, or add your own account. Leave “VNC viewers may control screen with password” off." },
    { title: "Know your sign-in", detail: "The card asks for this Mac's user and password: the short account name (Terminal: whoami, or the folder under /Users) and the password you log in with. Nothing set by Tailscale." },
    { title: "Keep it reachable", detail: "System Settings → Energy (Battery → Options on a laptop): turn on Wake for network access and stop it sleeping when the display is off. A sleeping Mac shows as offline." },
  ],
  windows: [
    { title: "Join the company tailnet", detail: "Install Tailscale and sign in with the company account. In its tray menu, turn on Run unattended so it's connected before anyone logs in.", link: TAILSCALE },
    { title: "Install a VNC server", detail: "Windows' own Remote Desktop speaks RDP, which the card doesn't. Install TigerVNC's server: the file named tigervnc64-winvnc, not the viewer. In its installer, keep the boxes that register it as a service and start it.", link: { label: "Get TigerVNC", url: "https://sourceforge.net/projects/tigervnc/files/stable/" } },
    { title: "Set its password", detail: "Start menu → Configure VNC Service → Authentication → Configure: set the password (its first 8 characters count) and keep the port at 5900. The card asks only for this password, not a Windows user." },
    { title: "Let only the tailnet in", detail: "The installer adds no firewall rule. In Windows Defender Firewall → Advanced settings, add an inbound rule for TCP port 5900 with remote addresses 100.64.0.0/10. In Configure VNC Service → Connections, set the access list to allow 100.64.0.0/10 and refuse the rest." },
    { title: "Keep it reachable", detail: "Settings → System → Power: set Sleep to Never while plugged in. A sleeping PC shows as offline." },
  ],
  linux: [
    { title: "Join the company tailnet", detail: "Install Tailscale from your distribution's package (Tailscale's Linux page lists them), then sudo tailscale up and sign in with the company account.", link: { label: "Tailscale for Linux", url: "https://tailscale.com/download/linux" } },
    { title: "Start a VNC server", detail: "On X11: x11vnc -storepasswd once, then x11vnc -usepw -forever -display :0. On Wayland: wayvnc. Keep it on port 5900, or set the card's port to match." },
    { title: "Know your sign-in", detail: "The card asks for the VNC password you stored, not a Linux user." },
  ],
};

/** the line on a Tailnet · Remote card that points at this page */
export const SETUP_POINTER = "Setting a computer up? On it, open Foundation → Settings → Remote.";
