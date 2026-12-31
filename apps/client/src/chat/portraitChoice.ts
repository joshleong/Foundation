import { useSyncExternalStore } from "react";
import { SERVER } from "../lib/api";
import { CHAT_SERVER } from "./server";
import { profileKey } from "./gatherLook";

const changed = "chatform:portrait";
const keyFor = (id: string) => profileKey(CHAT_SERVER || SERVER || location.origin, id);

function subscribe(notify: () => void) {
  window.addEventListener(changed, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", notify);
  };
}

export function usePortraitChoice(id: string) {
  const key = keyFor(id);
  return useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key); }
    catch { return null; }
  });
}

export function rememberPortrait(id: string, choice: string) {
  try {
    localStorage.setItem(keyFor(id), choice);
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}
