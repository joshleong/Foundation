/**
 * The agents that could be assigned, kept ready (2026-11-16): the server's own and this computer's,
 * with how each stands. Asked when the shell opens and again whenever something looks at it, so the
 * panel that adds an agent never opens on "looking for agents…": the list is already there.
 */

import { useSyncExternalStore } from "react";
import { api } from "./api";
import { FLOWFORM } from "../backend/line";
import { fetchCapabilities } from "./capabilities";
import type { AvailableAgent } from "./posted";
import type { T3Host } from "../shell/AgentsPane";

/** an agent that could be assigned, with (from a current server) one sentence on where it runs and who pays */
export type OfferedAgent = AvailableAgent & { runs?: string };

export interface Available {
  agents: OfferedAgent[];
  t3: "off" | "starting" | "running" | "error";
  /** this computer's agent host, as it last answered (its agents' sign-in state, its work) */
  host: T3Host | null;
  /** the server's /mcp takes `mode=code` (docs/agent-harness.md §3): it says so with `codeMode: true` */
  codeMode: boolean;
  loaded: boolean;
}

let now: Available = { agents: [], t3: "off", host: null, codeMode: false, loaded: false };
const subs = new Set<() => void>();
let asking: Promise<void> | null = null;

async function readAvailable(): Promise<Available> {
  const caps = FLOWFORM ? null : await fetchCapabilities();
  if (caps && (!caps.loaded || (caps.grids === "sync" && !caps.gridCouncil))) {
    return { agents: [], t3: "off", codeMode: false, host: null, loaded: true };
  }
  const [a, host] = await Promise.all([
    api<{ agents: OfferedAgent[]; t3?: Available["t3"]; codeMode?: boolean }>("/api/agents/available"),
    caps?.grids === "sync" ? null : api<T3Host>("/api/t3host").catch(() => null),
  ]);
  return { agents: a.agents, t3: a.t3 ?? "off", host, codeMode: a.codeMode === true, loaded: true };
}

export function refreshAvailable(): Promise<void> {
  asking ??= readAvailable()
    .then((next) => {
      now = next;
      subs.forEach((f) => f());
    })
    .catch(() => {
      if (!now.loaded) {
        now = { ...now, loaded: true };
        subs.forEach((f) => f());
      }
    })
    .finally(() => {
      asking = null;
    });
  return asking;
}

export function useAvailable(): Available {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      if (!now.loaded) void refreshAvailable();
      return () => subs.delete(f);
    },
    () => now,
  );
}
