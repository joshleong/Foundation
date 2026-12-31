import { colours } from "../panels/figureColours";
import { HAIRS, togetherLooks } from "../panels/togetherLooks";

export const DETAILS = ["plain", "glasses", "headphones"] as const;
export type Look = { hue: number; hair: number; detail: typeof DETAILS[number] };

export function startingLook(name: string): Look {
  const [{ hue, hair }] = togetherLooks([name]);
  return { hue, hair, detail: "plain" };
}

export function profileKey(server: string, id: string) {
  return `chatform:look:1:${encodeURIComponent(server)}:${encodeURIComponent(id)}`;
}

export function readLook(raw: string | null): Look | undefined {
  if (!raw) return;
  try {
    const { hue, hair, detail } = JSON.parse(raw);
    if (Number.isInteger(hue) && hue >= 0 && hue < colours.length &&
        Number.isInteger(hair) && hair >= 0 && hair < HAIRS && DETAILS.includes(detail)) {
      return { hue, hair, detail };
    }
  } catch { /* a skipped or invalid choice */ }
}

export function portraitSource(chat: { loaded: boolean; remote: boolean; me: { id: string } | null }, id: string) {
  if (!chat.loaded) return;
  if (!chat.remote) return "foundation";
  if (chat.me?.id === id) return "device";
}
