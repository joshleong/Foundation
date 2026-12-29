/**
 * What the connected Foundation server supports (`/api/capabilities`).
 *
 * A local desktop server has every local-computer feature enabled (`terminal`,
 * `browser`, `machines`, `vms`, `t3`, `vision`, `places`, `localDev`, `factoryform`). A hosted
 * Foundation server turns those off unless `FOUNDATION_ALLOW_HOST_TOOLS=1` is
 * set, so the client shows an honest hosted-server notice instead of Start
 * buttons for host tools. Older servers without `/api/capabilities` fall back
 * to `DEFAULT_CAPABILITIES` (all local features enabled, `loaded: true`).
 */

import { useEffect, useState } from "react";
import { api } from "./api";
import { FLOWFORM } from "../backend/line";
import { filePartsOf, type FileParts } from "./bigFiles";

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

export interface ServerCapabilities {
  loaded: boolean;
  hosted: boolean;
  allowHostTools: boolean;
  local: Record<LocalFeature, boolean>;
  chat: boolean;
  /** Shared grids and ChatForm (apps/chatserver) or a full Foundation server. */
  grids: "all" | "sync";
  /** A shared server must explicitly support live Grid calls. */
  gridHuddles?: "live";
  gridHuddleLinks?: boolean;
  gridHuddleHelpers?: boolean;
  gridHuddleCouncil?: boolean;
  /** A named seat can join another section of this shared Grid. */
  gridHuddleCouncilSections?: boolean;
  gridHuddleHistory?: boolean;
  /** Shared servers opt into Grid history separately from saved Huddles. */
  timeline?: boolean;
  activeGrids?: boolean;
  /** A shared council can hold seats without running agents. */
  gridCouncil?: "roster";
  /** A file bigger than a part goes to this server in parts (lib/bigFiles.ts); absent, files go whole. */
  fileParts?: FileParts;
  images: {
    serverLevels: boolean;
    widths: number[];
  };
}

export const DEFAULT_CAPABILITIES: ServerCapabilities = {
  loaded: false,
  hosted: false,
  allowHostTools: false,
  local: {
    terminal: true,
    browser: true,
    machines: true,
    vms: true,
    remotes: true,
    t3: true,
    vision: true,
    places: true,
    localDev: true,
    factoryform: true,
    artbooks: true,
  },
  chat: true,
  grids: "all",
  images: {
    serverLevels: true,
    widths: [64, 256, 512, 1024, 2048],
  },
};

let cached: ServerCapabilities | null = null;
/** Only the full Foundation server accepts agent turns with the current grid view. */
export const hasGridAgents = () => !FLOWFORM && cached?.grids === "all";
let inFlight: Promise<ServerCapabilities> | null = null;
const listeners = new Set<(c: ServerCapabilities) => void>();

export async function fetchCapabilities(force = false): Promise<ServerCapabilities> {
  if (cached && !force) return cached;
  if (inFlight && !force) return inFlight;
  inFlight = api<Partial<ServerCapabilities>>("/api/capabilities")
    .then((raw): ServerCapabilities => ({
      loaded: true,
      hosted: Boolean(raw.hosted),
      allowHostTools: Boolean(raw.allowHostTools),
      local: {
        ...DEFAULT_CAPABILITIES.local,
        ...(raw.local ?? {}),
      },
      chat: raw.chat ?? true,
      grids: raw.grids === "sync" ? "sync" : "all",
      gridHuddles: raw.gridHuddles === "live" ? "live" : undefined,
      gridHuddleLinks: raw.gridHuddleLinks === true,
      gridHuddleHelpers: raw.gridHuddleHelpers === true,
      gridHuddleCouncil: raw.gridHuddleCouncil === true,
      gridHuddleCouncilSections: raw.gridHuddleCouncilSections === true,
      gridHuddleHistory: raw.gridHuddleHistory === true,
      timeline: raw.timeline === true,
      activeGrids: raw.activeGrids === true,
      gridCouncil: raw.gridCouncil === "roster" ? "roster" : undefined,
      fileParts: filePartsOf(raw),
      images: {
        serverLevels: raw.images?.serverLevels ?? true,
        widths: Array.isArray(raw.images?.widths) && raw.images!.widths.length > 0 ? raw.images!.widths : DEFAULT_CAPABILITIES.images.widths,
      },
    }))
    .catch((e: unknown): ServerCapabilities => ({
      ...DEFAULT_CAPABILITIES,
      // only a server that says it has no such route (an older Foundation server) is taken as one with everything.
      // A server that could not be asked (offline, starting, an error) has said nothing: that is not remembered as
      // "a full Foundation server", and it is asked again
      loaded: (e as { status?: number } | null)?.status === 404,
    }))
    .then((next) => {
      cached = next.loaded ? next : null;
      inFlight = null;
      for (const fn of listeners) fn(next);
      if (!next.loaded) askAgain();
      return next;
    });
  return inFlight;
}

let again: ReturnType<typeof setTimeout> | undefined;
let waits = 0;
/** the server didn't say: ask again, a little later each time (2 s to 30 s), until it does */
function askAgain() {
  clearTimeout(again);
  again = setTimeout(() => void fetchCapabilities().then((c) => (waits = c.loaded ? 0 : waits)), Math.min(30_000, 2_000 * 2 ** waits++));
}

/** hear what the server says it supports, now if it is known and whenever it is learned (the chat model listens) */
export function onCapabilities(fn: (c: ServerCapabilities) => void): () => void {
  listeners.add(fn);
  if (cached) fn(cached);
  return () => void listeners.delete(fn);
}

export function useCapabilities(): ServerCapabilities {
  const [caps, setCaps] = useState<ServerCapabilities>(() => cached ?? DEFAULT_CAPABILITIES);
  useEffect(() => {
    const off = onCapabilities(setCaps);
    void fetchCapabilities();
    return off;
  }, []);
  return caps;
}

/** Wait for the server's answer before starting subscriptions and polls that
 * belong to the full Foundation server. Shared Grids have their own activity. */
export function useFullGridServer(): boolean {
  const caps = useCapabilities();
  return FLOWFORM || (caps.loaded && caps.grids === "all");
}
