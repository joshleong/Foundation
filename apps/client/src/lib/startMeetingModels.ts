import { call, inDesktopApp } from "../backend/native";
import { FLOWFORM } from "../backend/line";
import { localCouncilName } from "./sharedCouncil";
import { localWhisperAvailable } from "./sharedVoice";

export function canStartLocalCouncil() {
  return !FLOWFORM && inDesktopApp() && location.origin === "http://localhost:31440";
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Only from a person's invitation or retry. Merely showing the roster never launches a process. */
export async function ensureLocalCouncil() {
  const starting = canStartLocalCouncil() &&
    await call<void>("", "start_meeting_models").then(() => true, () => false);
  // A manually started companion also works in older builds. Give a cold desktop a bounded
  // window to start. A slow or missing speech service must never block a text conversation.
  const until = Date.now() + 6500;
  for (const delay of starting ? [0, 250, 500, 1000, 1500, 2000] : [0]) {
    if (delay) await wait(delay);
    const model = await localCouncilName().catch(() => undefined);
    if (model) {
      const whisper = await Promise.race([localWhisperAvailable(true), wait(1250).then(() => false)]);
      return { model, whisper };
    }
    if (Date.now() >= until) break;
  }
}
