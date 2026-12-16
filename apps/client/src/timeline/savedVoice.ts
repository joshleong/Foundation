import type { ReplayTimeline } from "@foundation/protocol";

type Speak = (speaker: string, text: string, ended: () => void) => () => void;

// Kokoro accepts 600 UTF-16 code units per request. Keep long Council replies intact.
function phrases(text: string) {
  const parts: string[] = [];
  while (text.length > 600) {
    const end = Math.max(text.lastIndexOf(". ", 599) + 1, text.lastIndexOf(" ", 600));
    const cut = end > 0 ? end : /[\uD800-\uDBFF]/.test(text[599]) ? 599 : 600;
    parts.push(text.slice(0, cut).trim());
    text = text.slice(cut).trimStart();
  }
  return [...parts, text].filter(Boolean);
}

/** Reading saved notes is local. Let the clock advance during a reply, holding at the
 * next agent or the end if synthesis takes longer. A seek never speaks skipped lines. */
export function savedVoice(timeline: ReplayTimeline, duration: number, speak: Speak) {
  const cues = timeline.lines.filter(l => l.source === "agent" && l.text.trim())
    .flatMap(line => phrases(line.text.trim()).map(text => ({
      line, text, offset: Math.min(line.at - timeline.session.startedAt, duration - 1),
    })));
  let index = 0;
  let generation = 0;
  let stop: (() => void) | undefined;
  const pause = () => {
    if (!stop) return;
    generation++;
    stop();
    stop = undefined;
    index--; // resume at the interrupted phrase
  };
  const reset = (at: number) => {
    pause();
    index = cues.findIndex(c => c.offset >= at);
    if (index < 0) index = cues.length;
  };
  const advance = (next: number) => {
    const cue = cues[index];
    if (!stop && cue && next >= cue.offset) {
      const token = ++generation;
      index++;
      stop = speak(cue.line.speaker, cue.text, () => {
        if (generation === token) stop = undefined;
      });
    }
    return stop ? Math.min(next, cues[index]?.offset ?? duration - 1) : next;
  };
  return { pause, reset, advance, get speaking() { return stop ? cues[index - 1]?.line.id : undefined; } };
}
