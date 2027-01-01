/**
 * Whether this server is hosted, and which local-computer features it may run (hosted.ts says why). On its own so that
 * what needs the answer and no database can have it: the desktop app's own T3 (t3here-cli.ts).
 */

import { config } from "./config.ts";
import { HttpError } from "./http.ts";

const LOOPBACK_NAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
/** this server is hosted: FOUNDATION_PUBLIC_URL names an address other than this computer */
export function hostedServer(): boolean {
  try {
    return !LOOPBACK_NAMES.has(new URL(config.publicUrl).hostname.toLowerCase());
  } catch {
    return false;
  }
}

export type LocalFeature =
  | "terminal"
  | "browser"
  | "machines"
  | "vms"
  | "remotes"
  | "t3"
  | "vision"
  | "places"
  | "localDev"
  | "factoryform"
  | "artbooks";

const FEATURE_LABELS: Record<LocalFeature, string> = {
  terminal: "The built-in terminal",
  browser: "The server's built-in browser",
  machines: "Local container machines",
  vms: "Local QEMU virtual machines",
  remotes: "JetKVMs on the tailnet",
  t3: "Local T3 agents",
  vision: "Vision Code on this computer",
  places: "Local computer folders (Places)",
  localDev: "This computer's local projects watch",
  factoryform: "Starting FactoryForm on this computer",
  artbooks: "Following a game's art book",
};

/** Whether host-level tools are explicitly unlocked on a hosted server. */
export function allowHostTools(): boolean {
  return process.env.FOUNDATION_ALLOW_HOST_TOOLS === "1";
}

/** Whether a local-computer feature may run on this server. */
export function localFeatureAllowed(_feature: LocalFeature): boolean {
  return !hostedServer() || allowHostTools();
}

/** Plain, honest one-sentence explanation when a local feature is turned off on a hosted server. */
export function hostedFeatureReason(feature: LocalFeature, label?: string): string {
  const what = (label ?? FEATURE_LABELS[feature]).trim();
  return `${what} runs on a local computer and is turned off on a hosted Foundation server.`;
}

/** Guard a route or action that requires a local-computer feature. */
export function requireLocalFeature(feature: LocalFeature, label?: string): void {
  if (!localFeatureAllowed(feature)) {
    throw new HttpError(403, hostedFeatureReason(feature, label));
  }
}
