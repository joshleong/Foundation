import { FLOWFORM } from "../backend/line";
import { inDesktopApp } from "../backend/native";
import type { GridPlace } from "../lib/openPlace";

export const CHAT_PATH = "/chatform/index.html";
export const chatWindow = !FLOWFORM && typeof window !== "undefined" && window.location?.pathname === CHAT_PATH;
/** Foundation on Windows owns both windows. Only ChatForm has a system title bar. */
export const nativeChat = !FLOWFORM && inDesktopApp() && typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);
export const nativeChatWindow = nativeChat && chatWindow;

/** A conversation or message address can pass between windows or through sign-in. */
export const chatPlace = (hash: string) => (/^#\/chat(\/[a-zA-Z0-9_-]{1,80}){0,8}$/.test(hash) ? hash : "");

export function chatHref(hash: string) {
  return CHAT_PATH + (chatPlace(hash) || "#/chat");
}

export type FoundationTarget = { kind: "settings" } | ({ kind: "grid" } & GridPlace);
type WindowTarget = FoundationTarget | { kind: "show" } | { kind: "chat"; hash: string };

/** Only the destination crosses windows. A chat place can also contain a label and an entire card. */
function destination(target: WindowTarget): WindowTarget {
  switch (target.kind) {
    case "chat": return { kind: "chat", hash: chatPlace(target.hash) || "#/chat" };
    case "grid": return { kind: "grid", board: target.board, object: target.object, section: target.section };
    case "show": return { kind: "show" };
    case "settings": return { kind: "settings" };
  }
}

export async function openChatWindow(target: WindowTarget) {
  if (!nativeChat) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("chat_window", { target: destination(target) });
  } catch {
    const { toast } = await import("../state/ui");
    toast(target.kind === "chat" ? "Couldn't open ChatForm." : "Couldn't open Foundation.", "bad");
  }
}

const id = (v: unknown) => typeof v === "string" && /^[a-zA-Z0-9_-]{1,200}$/.test(v);

/** Listen even before sign-in. The main window waits for its shell before opening a grid. */
export function listenChatWindow(open: (target: FoundationTarget) => void) {
  if (!nativeChat || chatWindow) return;
  let active = true;
  let off: (() => void) | undefined;
  void import("@tauri-apps/api/event").then(async ({ listen }) => {
    if (!active) return;
    off = await listen<FoundationTarget>("chatform-open", ({ payload: p }) => {
      if (!active) return;
      if (p?.kind === "settings") open({ kind: "settings" });
      if (p?.kind === "grid" && id(p.board) && (p.object == null || id(p.object)) && (p.section == null || id(p.section))) {
        open({ kind: "grid", board: p.board, object: p.object, section: p.section });
      }
    }, { target: "main" });
    if (!active) off();
  }).catch(() => { /* Foundation can still open normally without desktop links. */ });
  return () => { active = false; off?.(); };
}

/** Both live sockets hear a message. The focused window gets first chance to
 * alert (or stay quiet if it's being read). No ownership survives a closed window. */
export function alertOnce(server: string, account: string, message: string, alert: () => void) {
  if (!nativeChat || !navigator.locks) return alert();
  const name = "chatform:notice:" + JSON.stringify([server, account, message]);
  const claim = () => {
    void navigator.locks.request(name, { ifAvailable: true }, lock => {
      if (!lock) return;
      alert();
      // Allow for different socket delivery times without keeping message history.
      return new Promise<void>(release => setTimeout(release, 5000));
    }).catch(alert);
  };
  if (document.hasFocus()) claim();
  else setTimeout(claim, 150);
}

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

// Installation may be offered before ChatForm or the signed-in account loads.
let pending: InstallPrompt | undefined;
if (chatWindow && !nativeChat) {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pending = event as InstallPrompt;
  });
  window.addEventListener("appinstalled", () => { pending = undefined; });
}

export function promptInstall() {
  const event = pending;
  pending = undefined;
  return event?.prompt();
}
