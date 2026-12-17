import { call, inDesktopApp } from "../backend/native";
import { FLOWFORM } from "../backend/line";
import { localCouncilName } from "./sharedCouncil";
import { localWhisperAvailable } from "./sharedVoice";

export function canStartLocalCouncil() {
  return !FLOWFORM && inDesktopApp() && location.origin === "http://localhost:31440";
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// The Council can answer before the speech service has bound its port.
// A refused connection leaves time to try again within the same startup budget.
async function whisperReady() {
  const until = performance.now() + 1250;
  for (const delay of [0, 150, 300, 500]) {
    if (performance.now() + delay >= until) break;
    if (delay) await wait(delay);
    const remaining = until - performance.now();
    if (remaining <= 0) break;
    if (await Promise.race([localWhisperAvailable(true), wait(remaining)])) return true;
  }
  return false;
}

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
    if (model) return { model, whisper: await whisperReady() };
    if (Date.now() >= until) break;
  }
}
