import { type VoiceChoice } from "@foundation/protocol";
import { getState, requestSnap } from "../state/store";

export type GridTarget = { id: string; kind: "section" | "object"; name: string };

export function gridTargets(): GridTarget[] {
  const s = getState();
  const sections = Object.values(s.sections);
  const targets: GridTarget[] = sections.map(({ id, name }) => ({ id, name, kind: "section" }));
  for (const group of [s.notes, s.tables, s.panels, s.maps, s.media]) {
    for (const card of Object.values(group)) {
      const section = s.sections[card.sectionId];
      if (!card.name || !section || (section.host === card.id && section.name === card.name)) continue;
      targets.push({ id: card.id, name: card.name, kind: "object" });
    }
  }
  return targets;
}

export function frameTarget(target: GridTarget) {
  const current = gridTargets().find(t => t.id === target.id && t.kind === target.kind);
  if (!current || current.name !== target.name) return false;
  requestSnap({ kind: current.kind, id: current.id });
  return true;
}

export function describeChoice(choice: VoiceChoice, target?: GridTarget): string {
  switch (choice.kind) {
    case "focus": return target ? "Show “" + target.name + "”" : "That item is no longer available.";
    case "fit": return "Fit the grid";
    case "ask": return "Ask the grid’s agents";
    case "done": return "This looks complete. Check the picture.";
    case "risky": return "Finish this step yourself. It may have lasting effects.";
    case "unclear": return "No clear match. Name one item or describe the next step.";
    case "type": return "Type “" + choice.text + "”";
    default: return ({click: "Click", double: "Double-click", scrollUp: "Scroll up", scrollDown: "Scroll down"})[choice.kind] +
      " at " + Math.round(choice.x * 100) + "% across, " + Math.round(choice.y * 100) + "% down";
  }
}

/** The chooser is the person's. Release the stream before any decision can see the still. */
export async function gridPicture(signal: AbortSignal): Promise<string> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: true } as DisplayMediaStreamOptions);
  const video = document.createElement("video");
  const stop = () => stream.getTracks().forEach(t => t.stop());
  signal.addEventListener("abort", stop);
  try {
    signal.throwIfAborted();
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    signal.throwIfAborted();
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context || !canvas.width || !canvas.height) throw new Error("No picture was captured.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    stop();
    signal.removeEventListener("abort", stop);
    video.srcObject = null;
  }
}
