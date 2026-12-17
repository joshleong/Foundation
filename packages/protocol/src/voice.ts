/** A decision describes one proposed step. Only a person can approve it. */
export type DesktopStep =
  | { kind: "click" | "double" | "scrollUp" | "scrollDown"; x: number; y: number }
  | { kind: "type"; text: string };

export type VoiceChoice =
  | { kind: "focus"; index: number }
  | { kind: "fit" | "ask" | "unclear" | "done" | "risky" }
  | DesktopStep;

export type VoiceProvider = "local" | "jev" | "openai" | "claude";
export interface VoiceAccess { jev: boolean; openai: boolean; openaiOverride: boolean; claude: boolean; desktop: boolean; screen: boolean }
/** Integer pixels in the captured preview, with an exclusive right and bottom edge. */
export interface VoiceRegion { x: number; y: number; width: number; height: number }
export interface VoiceFrame { frameId: string; title: string; image: string; width: number; height: number }
export interface VoicePreview { choice: VoiceChoice; approval?: string }

const norm = (s: string) => s.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");

/** The offline vocabulary is deliberately literal. No guessing between names or apps. */
export function localVoice(text: string, targets: string[], surface: "grid" | "window"): VoiceChoice {
  const words = norm(text);
  const unclear = { kind: "unclear" } as const;
  if (!words || /^(cancel|stop|never mind|nevermind)$/.test(words)) return unclear;
  if (surface === "window") {
    if (/^(send|buy|delete|pay|submit|install|run|publish)\b/.test(words)) return { kind: "risky" };
    const literal = /^type ([^\u0000-\u001f\u007f-\u009f]{1,256})$/iu.exec(text.trim());
    if (literal?.[1].trim()) return { kind: "type", text: literal[1] };
    const match = /^(click|double click|scroll up|scroll down)(?: at)?(?: (\d{1,3})%?[, ]+(\d{1,3})%?)?$/.exec(words);
    if (!match || (!match[2] && !words.startsWith("scroll"))) return unclear;
    const x = Number(match[2] ?? 50) / 100;
    const y = Number(match[3] ?? 50) / 100;
    if (x >= 1 || y >= 1) return unclear;
    const kinds = { click: "click", "double click": "double", "scroll up": "scrollUp", "scroll down": "scrollDown" } as const;
    return { kind: kinds[match[1] as keyof typeof kinds], x, y };
  }

  if (/^(fit( (the )?(grid|board|all))?|show (the )?(whole grid|whole board|everything)|zoom out)$/.test(words)) return { kind: "fit" };
  const query = /^(?:show|find|go to|focus(?: on)?|zoom (?:in )?to) (.+)$/.exec(words);
  const name = query?.[1] ?? words;
  const labels = targets.map(norm);
  const matched = labels.includes(name) ? labels.map(l => l === name) : labels.map(l => !!query && l.includes(name));
  const index = matched.indexOf(true);
  if (index < 0) return query ? unclear : { kind: "ask" };
  return index === matched.lastIndexOf(true) ? { kind: "focus", index } : unclear;
}
