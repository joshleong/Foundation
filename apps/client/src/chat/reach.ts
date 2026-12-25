/**
 * What reaches me when I'm not looking, from this window's side (docs/reach.md; the rules: @foundation/protocol
 * reach.ts). The choices are the server's, so they are the same on every device; a device is on the list only by a
 * press on it (`addThisDevice`), through its own browser's push service and `public/sw.js`.
 *
 * A window can be told through push only where its pages and its chat server are one address: the service worker
 * asks that address, with its own sign-in, what is waiting. The desktop app shows its own notifications while it
 * runs (chat/notify.ts) and has no push service of its own.
 */

import { useEffect, useSyncExternalStore } from "react";
import type { ReachPrefs, ReachTold, ReachView } from "@foundation/protocol";
import { inDesktopApp } from "../backend/native";
import { FLOWFORM } from "../backend/line";
import { getChat, subscribeChat } from "./model";
import { chatCan } from "./serverLogic";
import { CHAT_REMOTE, chatApi } from "./server";
import { pushHere, deviceLabel, type PushHere } from "./reachLogic";

/** an admin also sees whether the mail service's key and address are set (never what they are) */
export type ReachSettings = ReachView & { keys?: Array<{ key: string; set: boolean; tail?: string }> };

interface ReachState {
  view: ReachSettings | null;
  why: string;
  /** this browser's own address on its push service, when it has one */
  here: string | null;
  can: PushHere;
}

let state: ReachState = { view: null, why: "", here: null, can: "no" };
const subs = new Set<() => void>();
const set = (patch: Partial<ReachState>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};

function whatHere(): PushHere {
  if (typeof window === "undefined" || FLOWFORM || CHAT_REMOTE || inDesktopApp()) return "no";
  const nav = navigator as Navigator & { standalone?: boolean };
  return pushHere({
    secure: window.isSecureContext,
    worker: "serviceWorker" in navigator,
    push: "PushManager" in window,
    permission: typeof Notification === "undefined" ? "unsupported" : Notification.permission,
    agent: navigator.userAgent,
    touch: navigator.maxTouchPoints,
    installed: nav.standalone === true || matchMedia("(display-mode: standalone)").matches,
  });
}

/** can this window's device be told while Foundation is closed, on this server, now */
export const pushedHere = () => state.can === "yes" && !!state.view;

const keyBytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function subscriptionHere(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function loadReach() {
  const s = getChat();
  if (!s.me || !chatCan(s.remote, s.features, "reach")) return;
  const can = whatHere();
  try {
    const [view, sub] = await Promise.all([chatApi<ReachSettings>("/api/chat/reach"), can === "yes" ? subscriptionHere().catch(() => null) : null]);
    set({ view, why: "", can, here: sub?.endpoint ?? null });
  } catch (e) {
    set({ why: (e as Error).message, can });
  }
}

export function useReach(): ReachState {
  useEffect(() => {
    void loadReach();
    let me = getChat().me?.id;
    return subscribeChat(() => {
      if (getChat().me?.id !== me) {
        me = getChat().me?.id;
        void loadReach();
      }
    });
  }, []);
  return useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state);
}

const post = async (path: string, json: unknown) => set({ view: await chatApi<ReachSettings>(path, { method: "POST", json }), why: "" });

export const saveReach = (prefs: Partial<ReachPrefs>) => post("/api/chat/reach", { prefs });
export const saveMail = (keys: Record<string, string>) => post("/api/chat/reach/mail", { keys });
export const tryMail = () => chatApi<{ ok: boolean; said: string }>("/api/chat/reach/mail/test", { method: "POST", json: {} });

/** from a press on this device: the browser asks its person, then this server may wake it */
export async function addThisDevice(): Promise<void> {
  const key = state.view?.pushKey;
  if (!key) throw new Error("The server isn't answering. Try again in a moment.");
  if ((await Notification.requestPermission()) !== "granted") {
    set({ can: whatHere() });
    throw new Error("This device said no. Allow notifications for Foundation in its settings, then turn this on.");
  }
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const reg = await navigator.serviceWorker.ready;
  const had = await reg.pushManager.getSubscription();
  // one made for another server's key (or this one's before it changed) can't be woken by this one
  const same = had?.options.applicationServerKey && String(new Uint8Array(had.options.applicationServerKey)) === String(keyBytes(key));
  if (had && !same) await had.unsubscribe();
  const sub = had && same ? had : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await post("/api/chat/reach/devices", { address: sub.endpoint, label: deviceLabel(navigator.userAgent, navigator.maxTouchPoints) });
  set({ here: sub.endpoint, can: whatHere() });
}

export async function removeThisDevice(): Promise<void> {
  const sub = await subscriptionHere().catch(() => null);
  await post("/api/chat/reach/devices/remove", { address: sub?.endpoint ?? state.here ?? "" });
  await sub?.unsubscribe().catch(() => false);
  set({ here: null });
}

export const removeDevice = (id: string) => post("/api/chat/reach/devices/remove", { id });
export const tryDevices = () => chatApi<{ told: number }>("/api/chat/reach/devices/test", { method: "POST", json: {} }).then((r) => r.told);

/** how the people I asked into a huddle were told (only of my own invitation) */
export const askIn = (o: { email: string; board: string; object: string; name: string; once: string }) =>
  chatApi("/api/chat/reach/ask", { method: "POST", json: { email: o.email, board: o.board, object: o.object, name: o.name, request_id: o.once } });
export const toldOf = (message: string) => chatApi<{ people: ReachTold[] }>(`/api/chat/messages/${encodeURIComponent(message)}/reach`).then((r) => r.people);

let started = false;
/** a notification pressed while a window is open: that window goes there (public/sw.js), whichever place it is on */
export function startReach() {
  if (started || typeof navigator === "undefined" || !("serviceWorker" in navigator) || whatHere() === "no") return;
  started = true;
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent<{ t?: string; url?: string }>) => {
    if (e.data?.t !== "foundation:open" || typeof e.data.url !== "string") return;
    const to = new URL(e.data.url, window.location.origin);
    if (to.origin !== window.location.origin) return;
    if (to.search === window.location.search && to.hash) window.location.hash = to.hash;
    else window.location.assign(to.href);
  });
}
