/**
 * Models from other labs, by API (2026-12-02; server: apps/server/src/vendors.ts): ChatGPT (OpenAI), Gemini, Kimi
 * and Amazon, each run by Foundation itself on a key an admin stores here. How each stands, kept ready like the
 * Claude status (lib/claudeAgents.ts); an older server (404) has none.
 */

import { useSyncExternalStore } from "react";
import { api } from "./api";

export type VendorId = "openai" | "gemini" | "kimi" | "amazon" | "local";
/** the server's agent key for one: a lab's is `api:<vendor>`; the model on its own computer is `local` */
export const agentKeyOf = (v: VendorId): string => (v === "local" ? "local" : `api:${v}`);

export interface VendorState {
  vendor: VendorId;
  label: string;
  company: string;
  configured: boolean;
  last4?: string;
  model: string;
  region?: string;
  keyPage: string;
  keyHint: string;
  /** the local model's: where it is asked, for an admin */
  address?: string;
}

export interface Vendors {
  list: VendorState[];
  /** the model on the server's own computer: an address and no key. Null: this server predates it */
  local: VendorState | null;
  loaded: boolean;
  /** the server predates vendors */
  older: boolean;
}

let now: Vendors = { list: [], local: null, loaded: false, older: false };
const subs = new Set<() => void>();
let asking: Promise<void> | null = null;
const tell = () => subs.forEach((f) => f());

interface LocalAnswer {
  local: { configured: boolean; address?: string; model: string };
  models?: string[];
}
const LOCAL = "/api/agents/local";
const asVendor = ({ local }: LocalAnswer): VendorState => ({ vendor: "local", label: "Local", company: "this computer", keyPage: "https://ollama.com/download", keyHint: "http://127.0.0.1:11434/v1", ...local });

export function refreshVendors(): Promise<void> {
  asking ??= Promise.all([api<{ vendors: VendorState[] }>("/api/agents/vendors"), api<LocalAnswer>(LOCAL).then(asVendor, () => null)])
    .then(([r, local]) => {
      now = { list: r.vendors, local, loaded: true, older: false };
      tell();
    })
    .catch((e: Error & { status?: number }) => {
      now = { ...now, loaded: true, older: e.status === 404 || /not found/i.test(e.message) };
      tell();
    })
    .finally(() => {
      asking = null;
    });
  return asking;
}

export function useVendors(): Vendors {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      if (!now.loaded) void refreshVendors();
      return () => subs.delete(f);
    },
    () => now,
  );
}

export async function storeVendorKey(v: VendorId, key: string, region?: string): Promise<VendorState> {
  const r = await api<{ vendor: VendorState }>(`/api/agents/vendors/${v}/key`, { method: "PUT", json: { key, ...(region ? { region } : {}) } });
  await refreshVendors();
  return r.vendor;
}

export async function forgetVendorKey(v: VendorId): Promise<void> {
  await api(`/api/agents/vendors/${v}/key`, { method: "DELETE", json: { confirm: true } });
  await refreshVendors();
}

export async function vendorModels(v: VendorId): Promise<{ models: string[]; source: "live" | "builtin" }> {
  if (v === "local") return { models: (await api<LocalAnswer>(LOCAL)).models ?? [], source: "live" };
  return api(`/api/agents/vendors/${v}/models`);
}

/** where the local model is (an admin, at the server's computer): asked for its models before it is kept */
export async function setLocalModel(address: string): Promise<void> {
  await api(LOCAL, { method: "PUT", json: { address } });
  await refreshVendors();
}

export async function forgetLocalModel(): Promise<void> {
  await api(LOCAL, { method: "DELETE", json: { confirm: true } });
  await refreshVendors();
}

export async function setVendorModel(v: VendorId, model: string): Promise<void> {
  await api(v === "local" ? `${LOCAL}/model` : `/api/agents/vendors/${v}/model`, { method: "PUT", json: { model } });
  await refreshVendors();
}
