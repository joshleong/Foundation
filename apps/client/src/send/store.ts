/**
 * Send's line to the desktop shell (the `send` plugin, crates/foundation-send-tauri; src-tauri/src/send.rs) and the one copy of its state every part
 * of the page reads: the rail and the Received tab in the Clipboard, and the card that asks about
 * an incoming transfer.
 *
 * Whether Send is here is asked of the shell (`plugin:send|state`), as the capture clipboard asks
 * `capture_shell`: a browser tab, the Beta shell and an older app answer no, and nothing is drawn.
 * The team's devices come from this Foundation server (`/api/devices`); the Beta line has none.
 */
import { useSyncExternalStore } from "react";
import { FLOWFORM } from "../backend/line";
import { api } from "../lib/api";
import { probesFor, upsertDevice, upsertTransfer, type Device, type Identity, type Look, type SendEvent, type SendInfo, type TailnetPeer, type TeamDevice, type Transfer } from "./model";

const inShell = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args, headers ? { headers } : undefined);
}

export interface SendView {
  /** false until the shell answered; then whether it has Send at all */
  ready: boolean;
  available: boolean;
  identity: Identity | null;
  receiving: boolean;
  devices: Device[];
  transfers: Transfer[];
  addresses: string[];
  saveDir: string;
  team: TeamDevice[];
  tailnet: TailnetPeer[];
  /** why the tailnet isn't listed (no Tailscale here), shown once */
  tailnetNote: string | null;
  looking: boolean;
  /** how far the search is, as the shell tells it */
  look: Look | null;
  /** when it was last begun */
  lookedAt: number;
}

let view: SendView = { ready: false, available: false, identity: null, receiving: false, devices: [], transfers: [], addresses: [], saveDir: "", team: [], tailnet: [], tailnetNote: null, looking: false, look: null, lookedAt: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<SendView>) => {
  view = { ...view, ...patch };
  for (const fn of listeners) fn();
};

let started: Promise<void> | null = null;

/** ask the shell once; then follow its events */
function start(): Promise<void> {
  if (started) return started;
  started = (async () => {
    if (!inShell) return set({ ready: true, available: false });
    let info: SendInfo;
    try {
      info = await invoke<SendInfo>("plugin:send|state");
    } catch {
      return set({ ready: true, available: false });
    }
    set({ ready: true, available: true, ...info });
    const { listen } = await import("@tauri-apps/api/event");
    await listen<SendEvent>("foundation-send", ({ payload: e }) => {
      if (e.kind === "device") set({ devices: upsertDevice(view.devices, e.device) });
      else if (e.kind === "deviceGone") set({ devices: view.devices.filter((d) => d.fingerprint !== e.fingerprint) });
      else if (e.kind === "transfer") {
        set({ transfers: upsertTransfer(view.transfers, e.transfer) });
        const t = e.transfer;
        if (t.direction === "in" && t.state === "done") void import("./arrivals").then((m) => m.takeIn(t, peerName(t.peer.fingerprint, t.peer.alias)));
      }
      else if (e.kind === "receiving") set({ receiving: e.on });
      else if (e.kind === "looking") set({ look: { asked: e.asked, of: e.of, networks: e.networks }, looking: !e.done });
    });
    void refreshTeam();
  })();
  return started;
}

export function useSend(): SendView {
  void start();
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => view,
  );
}

export const getSend = () => view;

/** a device's name: the team's for a registered fingerprint, otherwise what it calls itself */
export function peerName(fingerprint: string, alias: string): string {
  const t = view.team.find((d) => d.fingerprint === fingerprint);
  if (!t) return alias;
  return t.mine || t.alias.toLowerCase().includes(t.owner.name.toLowerCase()) ? t.alias : `${t.alias} (${t.owner.name})`;
}

/** the team's devices on this server; nothing on the Beta line or for a viewer */
export async function refreshTeam(): Promise<TeamDevice[]> {
  if (FLOWFORM) return [];
  try {
    const { devices } = await api<{ devices: TeamDevice[] }>("/api/devices");
    set({ team: devices });
    return devices;
  } catch {
    return view.team;
  }
}

/** put this computer on the team's list, under the signed-in person: a person's press (Receive) */
async function register() {
  if (FLOWFORM || !view.identity) return;
  const { fingerprint, alias, deviceType, port } = view.identity;
  try {
    await api("/api/devices", { method: "POST", json: { fingerprint, alias, deviceType, port, addresses: view.addresses } });
    await refreshTeam();
  } catch {
    /* signed out, or a viewer: Send still works nearby */
  }
}

export async function setReceiving(on: boolean): Promise<void> {
  const now = await invoke<boolean>("plugin:send|receive", { on });
  set({ receiving: now });
  if (now) void register();
}

export async function rename(alias: string): Promise<void> {
  const identity = await invoke<Identity>("plugin:send|rename", { alias });
  set({ identity });
  if (view.receiving) void register();
}

/** the longest a search is waited for, should its end never be told */
const LOOK_MAX = 20_000;
let looked = 0;

/** look for devices: nearby, the team's, the tailnet's. The shell tells how far it is, and when it is over */
export async function lookAround(): Promise<void> {
  if (view.looking) return;
  const mine = ++looked;
  set({ looking: true, look: null, lookedAt: Date.now() });
  setTimeout(() => mine === looked && view.looking && set({ looking: false }), LOOK_MAX);
  try {
    const [team, tailnet] = await Promise.all([refreshTeam(), invoke<TailnetPeer[]>("plugin:send|tailnet").then((t) => (set({ tailnet: t, tailnetNote: null }), t)).catch((e) => (set({ tailnetNote: String(e) }), [] as TailnetPeer[]))]);
    await invoke("plugin:send|look_around", { extra: probesFor(team, tailnet, view.identity?.fingerprint ?? null) });
  } catch (e) {
    set({ looking: false });
    throw e;
  }
}

/** the devices were asked for: search, unless that was just done */
export const lookOnce = () => (Date.now() - view.lookedAt < 60_000 ? Promise.resolve() : lookAround());

/** a device by the address a person typed */
export const addByAddress = (address: string) => invoke<Device>("plugin:send|add", { address }).then((d) => (set({ devices: upsertDevice(view.devices, d) }), d));

/** as much of a file as goes over in one write; the shell takes no more than twice this */
const SLICE = 16 * 1024 * 1024;
const plainName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").slice(0, 200) || "file";

async function stage(file: Blob, name: string): Promise<{ kind: "staged"; stage: string; name: string }> {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const clean = plainName(name);
  let at = 0;
  do {
    const end = Math.min(file.size, at + SLICE);
    await invoke<void>("plugin:send|stage", new Uint8Array(await file.slice(at, end).arrayBuffer()), { "x-send-stage": id, "x-send-name": clean, "x-send-at": String(at), "x-send-more": end < file.size ? "1" : "0" });
    at = end;
  } while (at < file.size);
  return { kind: "staged", stage: id, name: clean };
}

export type Outgoing = { file: Blob; name: string } | { text: string };

/** send files and words to a device: a person's press */
export async function sendTo(fingerprint: string, items: Outgoing[]): Promise<string> {
  const staged = await Promise.all(items.map((i) => ("text" in i ? { kind: "text", text: i.text } : stage(i.file, i.name))));
  return invoke<string>("plugin:send|items", { to: fingerprint, items: staged });
}

export const answer = (transfer: string, accept: boolean) => invoke<void>("plugin:send|answer", { transfer, accept });
export const cancel = (transfer: string) => invoke<void>("plugin:send|cancel", { transfer });
export const openReceived = (path: string, reveal = false) => invoke<void>("send_open", { path, reveal });
export const readReceived = async (path: string, mime: string) => new Blob([await invoke<ArrayBuffer>("plugin:send|read", { path })], { type: mime });
