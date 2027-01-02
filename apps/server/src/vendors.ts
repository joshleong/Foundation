/**
 * Models from other labs, by API (2026-12-02, Josh: "add back Gemini, ChatGPT, Kimi, and … [Amazon's] open-weight
 * model … which I believe currently only can be operated by API"). Each is a kind of its own (agentkinds.ts), run by
 * Foundation itself on a key an admin stored here, through the vendor's OpenAI-compatible Chat Completions API and
 * the same board tools as Claude on the API (agent.ts runVendor). T3 stays the separate harness for agents that run
 * as programs on this computer (Codex, Antigravity…); nothing here goes through T3.
 *
 * | kind        | key          | where it is asked                                                    |
 * |-------------|--------------|----------------------------------------------------------------------|
 * | openai-api  | `api:openai` | OpenAI (ChatGPT's models), api.openai.com/v1                          |
 * | gemini-api  | `api:gemini` | Google's Gemini API, its OpenAI-compatible endpoint                   |
 * | kimi-api    | `api:kimi`   | Moonshot's Kimi, api.moonshot.ai/v1                                   |
 * | amazon-api  | `api:amazon` | Amazon Bedrock's runtime endpoint (`bedrock-runtime`, `/openai/v1`), in the region an admin picks: Ergo, Amazon's open-weight model, by its inference profiles |
 *
 * The same rules as Anthropic's key: sealed at rest, held unsealed in memory only, never returned (its last four
 * characters at most), never logged (the audit names the vendor, never the value), never in a child's environment
 * or a URL; set and cleared by an admin in person, checked against the vendor's model list before it is kept.
 * A vendor seat never falls through to another vendor or to Claude.
 *
 * Amazon serves Ergo on `bedrock-runtime` only, which has no OpenAI `/models`: its list is Bedrock's own
 * ListInferenceProfiles (`bedrock.<region>.amazonaws.com`), asked with the same key, and a model is named by its
 * inference profile (`global.amazon.ergo-1.0`, `us.amazon.ergo-1.0`), never the base id.
 *
 * **A model on this computer** (2026-12-24, card harness-local-model) is the fifth, `local`, kept apart from the four
 * labs because it has an address and no key: Ollama, LM Studio, llama.cpp or anything else that speaks the same Chat
 * Completions. It spends nothing. Its address is this server's setting, set by an admin at this computer (network.ts
 * LOCAL_ONLY), never read from an ask: loopback or a private network's number only (localAddress), no redirects, and
 * checked again each time it is used. A refusal from it is told by its status alone, never by what it said.
 *
 * Tests point a vendor at a stand-in with FOUNDATION_VENDOR_BASE_<VENDOR>, and its model list with
 * FOUNDATION_VENDOR_CATALOG_<VENDOR> (loopback only).
 */

import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { AgentKind, UserInfo } from "@foundation/protocol";
import { audit } from "./audit.ts";
import { store, stored } from "./agentkinds.ts";
import { scrub } from "./secretwords.ts";
import { HttpError } from "./http.ts";

export type Vendor = "openai" | "gemini" | "kimi" | "amazon" | "local";
/** the labs, each on a key an admin stores */
export const VENDOR_LIST: Vendor[] = ["openai", "gemini", "kimi", "amazon"];
/** every one a seat may run on: the labs, and the model on this computer */
export const MODEL_SOURCES: Vendor[] = [...VENDOR_LIST, "local"];

export interface VendorInfo {
  id: Vendor;
  kind: AgentKind;
  /** the agent key a seat carries */
  key: string;
  /** what a person calls it */
  label: string;
  /** the mark it wears (characters/providers.tsx) */
  provider: "chatgpt" | "gemini" | "kimi" | "amazon" | "local";
  /** whose API, in words */
  company: string;
  /** where a person makes a key */
  keyPage: string;
  /** the vendor's own words for its key, for the form */
  keyHint: string;
  /** a key's shape: a typo is refused before anything is sent */
  keyShape: RegExp;
  /** the models offered when the list can't be asked for, best first */
  builtin: string[];
  /** a model id that's for chat (the list has embeddings, images, audio …) */
  chatModel: RegExp;
  /** it needs a region (Amazon) */
  region?: boolean;
  /** its model list, when it isn't the OpenAI-compatible `/models` on the same address */
  catalog?: { path: string; ids: (json: unknown) => string[] };
  /** what every chat request to it also carries */
  ask?: Record<string, unknown>;
}

/** the OpenAI-compatible list: `{ data: [{ id }] }` */
const OPENAI_MODELS: NonNullable<VendorInfo["catalog"]> = {
  path: "/models",
  ids: (json) => ((json as { data?: Array<{ id?: unknown }> }).data ?? []).map((m) => (typeof m.id === "string" ? m.id.replace(/^models\//, "") : "")),
};
/** Bedrock's ListInferenceProfiles: the profiles that are live for this key */
const BEDROCK_PROFILES: NonNullable<VendorInfo["catalog"]> = {
  path: "/inference-profiles?maxResults=1000",
  ids: (json) =>
    ((json as { inferenceProfileSummaries?: Array<{ inferenceProfileId?: unknown; status?: unknown }> }).inferenceProfileSummaries ?? []).map((p) =>
      typeof p.inferenceProfileId === "string" && (p.status === undefined || p.status === "ACTIVE") ? p.inferenceProfileId : "",
    ),
};

export const VENDORS: Record<Vendor, VendorInfo> = {
  openai: {
    id: "openai",
    kind: "openai-api",
    key: "api:openai",
    label: "ChatGPT",
    provider: "chatgpt",
    company: "OpenAI",
    keyPage: "https://platform.openai.com/api-keys",
    keyHint: "sk-…",
    keyShape: /^sk-[A-Za-z0-9_-]{20,400}$/,
    builtin: ["gpt-5.1", "gpt-5", "gpt-5-mini"],
    chatModel: /^(gpt-|o\d|chatgpt-)(?!.*(audio|realtime|transcribe|tts|image|search|embedding))/i,
  },
  gemini: {
    id: "gemini",
    kind: "gemini-api",
    key: "api:gemini",
    label: "Gemini",
    provider: "gemini",
    company: "Google",
    keyPage: "https://aistudio.google.com/apikey",
    keyHint: "AIza…",
    // AI Studio's keys are AIza… (39), and its newer ones carry dots (AQ.…): the shape only refuses what no key is
    keyShape: /^[A-Za-z0-9_.-]{20,400}$/,
    builtin: ["gemini-2.5-pro", "gemini-2.5-flash"],
    chatModel: /gemini-(?!.*(embedding|image|tts|audio|live))/i,
  },
  kimi: {
    id: "kimi",
    kind: "kimi-api",
    key: "api:kimi",
    label: "Kimi",
    provider: "kimi",
    company: "Moonshot",
    keyPage: "https://platform.moonshot.ai/console/api-keys",
    keyHint: "sk-…",
    keyShape: /^sk-[A-Za-z0-9_-]{20,400}$/,
    builtin: ["kimi-k2-thinking", "kimi-k2-0905-preview"],
    chatModel: /^(kimi|moonshot)/i,
  },
  amazon: {
    id: "amazon",
    kind: "amazon-api",
    key: "api:amazon",
    label: "Amazon",
    provider: "amazon",
    company: "Amazon Bedrock",
    keyPage: "https://console.aws.amazon.com/bedrock/home#/api-keys/long-term/create",
    keyHint: "a Bedrock API key",
    keyShape: /^[A-Za-z0-9+/=_.-]{20,2000}$/,
    builtin: ["global.amazon.ergo-1.0", "us.amazon.ergo-1.0"],
    chatModel: /^(?!.*(embed|rerank|image|canvas|reel|sonic|video|stability|twelvelabs))/i,
    region: true,
    catalog: BEDROCK_PROFILES,
    // Ergo always reasons, and its reasoning comes out of the output limit (Amazon asks for 8,192 at least)
    ask: { max_completion_tokens: 32768 },
  },
  local: {
    id: "local",
    kind: "local-openai",
    key: "local",
    label: "Local",
    provider: "local",
    company: "The local model server",
    keyPage: "https://ollama.com/download",
    keyHint: "http://127.0.0.1:11434/v1",
    // it has no key: nothing is one
    keyShape: /^(?!)/,
    builtin: [],
    chatModel: /^(?!.*(embed|rerank|whisper|bge-|minilm))/i,
  },
};

/** a model on this computer may have to be read off the disk before it says anything: this many times the usual silence */
export const LOCAL_PATIENCE = 4;

const REGION = /^[a-z]{2}(-gov)?-[a-z]+-\d$/;
const DEFAULT_REGION = "us-east-1";

export function vendorOfKind(kind: AgentKind | null | undefined): Vendor | null {
  return MODEL_SOURCES.find((v) => VENDORS[v].kind === kind) ?? null;
}
export function vendorOfKey(key: string): Vendor | null {
  return MODEL_SOURCES.find((v) => VENDORS[v].key === key) ?? null;
}

export function vendorRegion(v: Vendor): string {
  return stored(`${v}_region`) || DEFAULT_REGION;
}

/** a stand-in's address from the environment: loopback only, else nothing */
function standIn(name: string): string {
  const env = (process.env[name] ?? "").trim().replace(/\/+$/, "");
  return env && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env) ? env : "";
}

/** where a vendor's OpenAI-compatible API is (a stand-in on loopback in tests) */
export function vendorBase(v: Vendor): string {
  const env = standIn(`FOUNDATION_VENDOR_BASE_${v.toUpperCase()}`);
  if (env) return env;
  switch (v) {
    case "openai":
      return "https://api.openai.com/v1";
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta/openai";
    case "kimi":
      return "https://api.moonshot.ai/v1";
    case "amazon":
      return `https://bedrock-runtime.${vendorRegion(v)}.amazonaws.com/openai/v1`;
    case "local":
      return localAddress(stored("local_address"));
  }
}

/** where Google's own API is, for what isn't a chat: pictures (pictureai.ts). The same stand-in as its chats in a test */
export const vendorNative = (): string => standIn("FOUNDATION_VENDOR_BASE_GEMINI") || "https://generativelanguage.googleapis.com/v1beta";

const LOCAL_V4 = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/**
 * An address a local model may be asked at, tidied, or "": http or https, `localhost` or a number that is loopback or
 * a private network's (never a name, which could come to mean another place; never link-local, where clouds keep
 * their machines' credentials), with nothing in it but a path.
 */
export function localAddress(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 200) return "";
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return "";
  }
  if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password || u.search || u.hash) return "";
  // URL has already written every spelling of a number (0x7f.1, 2130706433) the one way
  const v4 = /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) && LOCAL_V4.test(u.hostname);
  const v6 = u.hostname === "[::1]" || /^\[f[cd][0-9a-f]{2}:/.test(u.hostname);
  if (!(u.hostname === "localhost" || v4 || v6)) return "";
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

/** can a seat run on it now: a lab by its key, the local one by its address and a model */
export function vendorReady(v: Vendor): boolean {
  return v === "local" ? Boolean(vendorBase(v) && vendorModel(v)) : Boolean(vendorKey(v));
}

/** where a vendor's model list is asked: its API, except Amazon's (Bedrock's own address, in the same region) */
function vendorCatalogBase(v: Vendor): string {
  if (v !== "amazon") return vendorBase(v);
  return standIn("FOUNDATION_VENDOR_CATALOG_AMAZON") || `https://bedrock.${vendorRegion(v)}.amazonaws.com`;
}

/** the key, from the server's own store (never from a request after it was set) */
export function vendorKey(v: Vendor): string {
  return stored(`${v}_key`);
}

export function vendorModel(v: Vendor): string {
  return stored(`${v}_model`) || VENDORS[v].builtin[0] || "";
}

export interface VendorState {
  vendor: Vendor;
  label: string;
  company: string;
  configured: boolean;
  last4?: string;
  model: string;
  region?: string;
  keyPage: string;
  keyHint: string;
}

export function vendorState(v: Vendor): VendorState {
  const k = vendorKey(v);
  const i = VENDORS[v];
  return {
    vendor: v,
    label: i.label,
    company: i.company,
    configured: Boolean(k),
    ...(k.length >= 16 ? { last4: k.slice(-4) } : {}),
    model: vendorModel(v),
    ...(i.region ? { region: vendorRegion(v) } : {}),
    keyPage: i.keyPage,
    keyHint: i.keyHint,
  };
}

export function vendorStates(): VendorState[] {
  return VENDOR_LIST.map(vendorState);
}

/** a request to a vendor: the key as a bearer, never in the URL; the base from vendorBase (or its model list's) only */
/**
 * Asking the model on this computer. Not `fetch`, which gives up by itself after 300 s without a header: a whole answer
 * comes at once here, and a slow model can be longer than that. When to stop is the caller's (`signal`). A redirect is
 * not followed: it could lead off this network.
 */
function localFetch(url: string, init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal }): Promise<Response> {
  return new Promise((ok, no) => {
    const { method, headers, body, signal } = init;
    const req = (url.startsWith("https:") ? httpsRequest : httpRequest)(url, { method, signal, headers: { ...headers, ...(body ? { "content-length": String(Buffer.byteLength(body)) } : {}) } }, (res) => {
      const status = res.statusCode ?? 502;
      if (status < 200 || (status >= 300 && status < 400)) {
        res.destroy();
        return no(new Error("the local model server sent this elsewhere"));
      }
      const parts: Buffer[] = [];
      res.on("data", (b: Buffer) => parts.push(b)).on("error", no).on("end", () => ok(new Response(status === 204 || status === 205 ? null : Buffer.concat(parts), { status, headers: { "content-type": res.headers["content-type"] ?? "application/json" } })));
    });
    req.on("error", no);
    req.end(body);
  });
}

export async function vendorFetch(v: Vendor, path: string, init: { method?: string; body?: unknown; key?: string; signal?: AbortSignal; timeoutMs?: number; catalog?: boolean } = {}): Promise<Response> {
  const local = v === "local";
  const key = local ? "" : (init.key ?? vendorKey(v));
  if (local && !vendorBase(v)) throw new HttpError(409, "No local model is set up here: an admin adds one in Settings → Agents.");
  if (!local && !key) throw new HttpError(409, `${VENDORS[v].label} has no API key here: an admin adds one in Settings → Agents.`);
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  init.signal?.addEventListener("abort", stop, { once: true });
  const t = init.timeoutMs ? setTimeout(stop, init.timeoutMs) : null;
  try {
    return await (local ? localFetch : fetch)(`${init.catalog ? vendorCatalogBase(v) : vendorBase(v)}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json", accept: "application/json" },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: ctrl.signal,
      redirect: "error",
    });
  } finally {
    if (t) clearTimeout(t);
    init.signal?.removeEventListener("abort", stop);
  }
}

/** a vendor's error, in words a person can act on (never the key) */
export async function vendorFailure(v: Vendor, res: Response): Promise<string> {
  if (v === "local") {
    if (res.status === 404) return `The local model server doesn't have ${vendorModel(v) || "that model"} (404). An admin can pick another in Settings → Agents.`;
    return `The local model server answered ${res.status}. Its own window or log says why.`;
  }
  const body = scrub((await res.text().catch(() => "")).slice(0, 600));
  const who = VENDORS[v].company;
  if (res.status === 401) return `${who} didn't accept the API key an admin stored (401). An admin can put in a new one in Settings → Agents.`;
  if (res.status === 403) return `${who} refused this key for that (403): ${body.slice(0, 300)}`;
  if (res.status === 404) return `${who} doesn't know this model here (404). An admin can pick another in Settings → Agents.`;
  if (res.status === 429) return `${who} is rate-limiting this key right now (429). Try again in a minute.`;
  return `${who}'s API answered ${res.status}: ${body.slice(0, 400)}`;
}

const modelsCache = new Map<Vendor, { at: number; models: string[] }>();

/**
 * Why a vendor turned a key down, from its status and its own words. Google answers a key it doesn't know with 400
 * ("API key not valid"), not 401, and a key whose project hasn't the API on with 403 (SERVICE_DISABLED): each is a
 * different thing for a person to do, so each has its own name.
 */
export type KeyRefusal = "key-refused" | "key-no-api" | "key-restricted" | "key-no-billing";
export function keyRefusal(status: number, body: string): KeyRefusal | null {
  const b = body.toLowerCase();
  if (status === 401) return "key-refused";
  if (status === 400 && /api[ _]key|api_key_invalid|invalid.*key/.test(b)) return "key-refused";
  if (status === 403 || status === 400) {
    if (/service_disabled|has not been used in project|is disabled|not enabled/.test(b)) return "key-no-api";
    if (/api_key_(http_referrer|ip_address|android_app|ios_app|service)_blocked|are blocked|referer|restrict/.test(b)) return "key-restricted";
    if (/billing|quota|insufficient/.test(b)) return "key-no-billing";
  }
  return status === 403 ? "key-refused" : null;
}

/** a pasted key as the vendor issued it: no quotes, spaces, line breaks or the invisible characters a copy can carry */
export function tidyKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[​-‍⁠﻿ ]/g, "")
    .trim()
    .replace(/^(?:export\s+)?[A-Z][A-Z0-9_]*\s*=\s*/, "")
    .replace(/^["'`]+|["'`;,]+$/g, "")
    .replace(/\s+/g, "");
}

async function listModels(v: Vendor, key?: string): Promise<string[]> {
  const catalog = VENDORS[v].catalog ?? OPENAI_MODELS;
  const res = await vendorFetch(v, catalog.path, { key, timeoutMs: 15_000, catalog: true });
  if (!res.ok) {
    const text = scrub((await res.clone().text().catch(() => "")).slice(0, 2000));
    const why = keyRefusal(res.status, text);
    const e = new HttpError(why ? 400 : 502, await vendorFailure(v, res));
    (e as { why?: KeyRefusal | null }).why = why;
    throw e;
  }
  return chatModels(v, await res.json().catch(() => ({})));
}

/** the models for chat in a vendor's list */
function chatModels(v: Vendor, json: unknown): string[] {
  const listed = (VENDORS[v].catalog ?? OPENAI_MODELS).ids(json);
  return listed.filter((id) => id && VENDORS[v].chatModel.test(id)).slice(0, 200);
}

/** the vendor's chat models (live, cached 10 minutes), else the built-in ones */
export async function vendorModels(v: Vendor): Promise<{ models: string[]; source: "live" | "builtin" }> {
  const c = modelsCache.get(v);
  if (c && Date.now() - c.at < 10 * 60_000) return { models: c.models, source: "live" };
  if (v === "local" ? !vendorBase(v) : !vendorKey(v)) return { models: VENDORS[v].builtin, source: "builtin" };
  try {
    const models = await listModels(v);
    if (!models.length) return { models: VENDORS[v].builtin, source: "builtin" };
    modelsCache.set(v, { at: Date.now(), models });
    return { models, source: "live" };
  } catch {
    return { models: VENDORS[v].builtin, source: "builtin" };
  }
}

export function parseVendor(raw: unknown): Vendor {
  if (typeof raw === "string" && (VENDOR_LIST as string[]).includes(raw)) return raw as Vendor;
  throw new HttpError(404, "No such model vendor");
}

/** an admin, in person, stores a vendor's key (and Amazon's region): checked against the vendor's model list first, then sealed */
export async function setVendorKey(user: Pick<UserInfo, "id" | "name">, v: Vendor, raw: unknown, rawRegion?: unknown): Promise<VendorState> {
  const i = VENDORS[v];
  const key = tidyKey(raw);
  if (!i.keyShape.test(key)) throw new HttpError(400, `That doesn't look like ${i.company === "Amazon Bedrock" ? "a Bedrock API key" : `${/^[AEIOU]/.test(i.company) ? "an" : "a"} ${i.company} API key`} (${i.keyHint}, one line).`, "key-shape");
  let region: string | null = null;
  if (i.region && rawRegion !== undefined && rawRegion !== null && rawRegion !== "") {
    region = typeof rawRegion === "string" ? rawRegion.trim().toLowerCase() : "";
    if (!REGION.test(region)) throw new HttpError(400, "Name an AWS region (us-east-1, eu-west-1 …).");
  }
  const before = region ? vendorRegion(v) : null;
  if (region) store(user, `${v}_region`, region);
  let models: string[];
  try {
    models = await listModels(v, key);
  } catch (e) {
    if (region) store(user, `${v}_region`, before === DEFAULT_REGION ? "" : (before ?? ""));
    const why = (e as { why?: KeyRefusal | null }).why;
    if (why === "key-refused") throw new HttpError(400, `${i.company} didn't accept that key: it doesn't know it. Copy it again from ${new URL(i.keyPage).host} (the whole key, with its copy button) and paste it here.`, why);
    if (why === "key-no-api") throw new HttpError(400, v === "gemini" ? `The key is real, but its Google Cloud project hasn't turned the Gemini API on. Make the key in AI Studio (it turns the API on), or enable the Generative Language API for that project.` : `The key is real, but ${i.company} hasn't turned this API on for its account or project. Turn it on at ${new URL(i.keyPage).host}, then try again.`, why);
    if (why === "key-restricted") throw new HttpError(400, `The key is real, but it is restricted (to a website, an app, an address or other APIs), so this server can't use it. Make an unrestricted key for Foundation, or allow the ${i.label} API and this computer on it.`, why);
    if (why === "key-no-billing") throw new HttpError(400, `${i.company} knows the key, but its account can't be charged or is over its quota. Check billing on ${i.company}'s site, then try again.`, why);
    if (e instanceof HttpError) throw new HttpError(502, `${scrub(e.message).slice(0, 300)} The key wasn't saved.`, "vendor-answer");
    throw new HttpError(502, `Couldn't reach ${i.company} to check the key, so it wasn't saved. Is this computer online? (${scrub((e as Error).message).slice(0, 160)})`, "vendor-unreachable");
  }
  store(user, `${v}_key`, key, { secret: true });
  modelsCache.delete(v);
  if (models.length) modelsCache.set(v, { at: Date.now(), models });
  // a model that this key can't use (or none yet): the best one it can
  const now = stored(`${v}_model`);
  if (models.length && (!now || !models.includes(now))) store(user, `${v}_model`, i.builtin.find((m) => models.includes(m)) ?? models[0]);
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, door: "http", action: "agent.key.set", target: i.key, service: v, decision: "allowed", result: "ok" });
  return vendorState(v);
}

export function clearVendorKey(user: Pick<UserInfo, "id" | "name">, v: Vendor): VendorState {
  store(user, `${v}_key`, "");
  modelsCache.delete(v);
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, door: "http", action: "agent.key.clear", target: VENDORS[v].key, service: v, decision: "allowed", result: "ok" });
  return vendorState(v);
}

const VENDOR_MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/-]{1,120}$/;

export async function setVendorModel(user: Pick<UserInfo, "id" | "name">, v: Vendor, raw: unknown): Promise<VendorState> {
  const model = typeof raw === "string" ? raw.trim() : "";
  if (!VENDOR_MODEL.test(model)) throw new HttpError(400, `Name a ${VENDORS[v].label} model id, as its model list gives it.`);
  const list = await vendorModels(v);
  if (list.source === "live" && !list.models.includes(model)) throw new HttpError(400, `${model} isn't one of the models ${v === "local" ? "the local model server has" : "this key can use"}.`);
  store(user, `${v}_model`, model);
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, door: "http", action: "agent.model.set", target: model, service: v, decision: "allowed", result: "ok" });
  return vendorState(v);
}

/** a model a person chose for one vendor seat (checked like the default); undefined: none chosen */
export async function vendorSeatModel(v: Vendor, raw: unknown): Promise<string | undefined> {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const model = typeof raw === "string" ? raw.trim() : "";
  if (!VENDOR_MODEL.test(model)) throw new HttpError(400, `Name a ${VENDORS[v].label} model id, as its model list gives it.`);
  const list = await vendorModels(v);
  if (list.source === "live" && !list.models.includes(model)) throw new HttpError(400, `${model} isn't one of the models ${v === "local" ? "the local model server has" : "this key can use"}.`);
  return model;
}

// ---------- the model on this computer ----------

export interface LocalState {
  configured: boolean;
  /** where it is asked; for an admin only */
  address?: string;
  model: string;
}

export function localState(admin: boolean): LocalState {
  const address = vendorBase("local");
  return { configured: vendorReady("local"), ...(admin && address ? { address } : {}), model: vendorModel("local") };
}

/** an admin, at this computer, says where the local model is: asked for its models first, then kept */
export async function setLocalAddress(user: Pick<UserInfo, "id" | "name">, raw: unknown): Promise<LocalState> {
  const address = localAddress(raw);
  if (!address) throw new HttpError(400, "Give the address as http://127.0.0.1:11434/v1: this computer, or a number on your own network.", "local-address");
  let models: string[];
  try {
    const res = await fetch(`${address}/models`, { headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new HttpError(502, `Something answered there with ${res.status}, not a list of models. Ollama's address ends in /v1.`, "local-answer");
    const json: unknown = await res.json().catch(() => null);
    models = chatModels("local", json && typeof json === "object" ? json : {});
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "Nothing answered there. Is the model server running?", "local-unreachable");
  }
  if (!models.length) throw new HttpError(409, "It answered, and has no chat model yet. Pull one (ollama pull qwen3:8b), then try again.", "local-empty");
  store(user, "local_address", address);
  modelsCache.set("local", { at: Date.now(), models });
  if (!models.includes(stored("local_model"))) store(user, "local_model", models[0]);
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, door: "http", action: "agent.local.set", target: "local", service: "local", decision: "allowed", result: "ok" });
  return localState(true);
}

export function clearLocalAddress(user: Pick<UserInfo, "id" | "name">): LocalState {
  store(user, "local_address", "");
  modelsCache.delete("local");
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, door: "http", action: "agent.local.clear", target: "local", service: "local", decision: "allowed", result: "ok" });
  return localState(true);
}

/** a reasoning model's thinking, out of its answer: some local servers leave it in the words, between think tags */
export function splitThinking(content: string): { thinking: string; text: string } {
  const m = /^\s*<think(?:ing)?>([\s\S]*?)(?:<\/think(?:ing)?>|$)/i.exec(content);
  return m ? { thinking: m[1].trim(), text: content.slice(m[0].length).trimStart() } : { thinking: "", text: content };
}

/** tests only */
export function _forgetVendorModels() {
  modelsCache.clear();
}
