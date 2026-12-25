/**
 * The Send tab's line to the native side (the `send` plugin, crates/foundation-send-tauri; docs/send.md).
 * The app's page asks for no event permission (capabilities/default.json), so it asks for the state instead:
 * once a second, and often while something is moving. In a browser (the simulator) there is no Send.
 */
import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Device, Identity, SendInfo } from "../../client/src/send/model.ts";

export const hasSend = isTauri();

export function useSendState(): { info: SendInfo | null; refresh: () => void; failed: string | null } {
  const [info, setInfo] = useState<SendInfo | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!hasSend) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const now = await invoke<SendInfo>("plugin:send|state");
        if (gone) return;
        setInfo(now);
        setFailed(null);
        const busy = now.transfers.some((t) => t.state === "moving" || t.state === "waiting" || t.state === "asking");
        timer = setTimeout(ask, document.hidden ? 4000 : busy ? 300 : 1000);
      } catch (e) {
        if (gone) return;
        setFailed(String(e));
        timer = setTimeout(ask, 3000);
      }
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [tick]);
  return { info, failed, refresh: () => setTick((t) => t + 1) };
}

export const setReceiving = (on: boolean) => invoke<boolean>("plugin:send|receive", { on });
export const rename = (alias: string) => invoke<Identity>("plugin:send|rename", { alias });
export const lookAround = () => invoke<void>("plugin:send|look_around", { extra: [] });
export const addByAddress = (address: string) => invoke<Device>("plugin:send|add", { address });
export const answer = (transfer: string, accept: boolean) => invoke<void>("plugin:send|answer", { transfer, accept });
export const cancel = (transfer: string) => invoke<void>("plugin:send|cancel", { transfer });
export const readReceived = async (path: string, mime: string) => new Blob([await invoke<ArrayBuffer>("plugin:send|read", { path })], { type: mime });

/** as much of a file as goes over in one write */
const SLICE = 8 * 1024 * 1024;
const plainName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").slice(0, 200) || "file";

/** one item the person picked: a photo, a video, a file, or words */
export type Picked = { id: string; file: File } | { id: string; text: string };

async function stage(file: File) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const name = plainName(file.name || "photo.jpg");
  let at = 0;
  do {
    const end = Math.min(file.size, at + SLICE);
    await invoke<void>("plugin:send|stage", new Uint8Array(await file.slice(at, end).arrayBuffer()), { headers: { "x-send-stage": id, "x-send-name": name, "x-send-at": String(at) } });
    at = end;
  } while (at < file.size);
  return { kind: "staged", stage: id, name };
}

/** send what the person picked to a device: their press */
export async function sendTo(fingerprint: string, items: Picked[]): Promise<string> {
  const staged = await Promise.all(items.map((i) => ("text" in i ? { kind: "text", text: i.text } : stage(i.file))));
  return invoke<string>("plugin:send|items", { to: fingerprint, items: staged });
}
