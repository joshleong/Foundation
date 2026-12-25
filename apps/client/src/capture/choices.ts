/** What a person chose to record with, kept on this device. Switching a source on here opens nothing: Record and Meeting do. */
import { useState } from "react";
import type { Engine } from "./speech";

export interface Choices {
  mic: boolean;
  /** what the computer plays: the others on a call */
  sound: boolean;
  /** ask for a part of the shared screen */
  area: boolean;
  /** write down what is said */
  words: boolean;
  /** seconds before a video begins */
  countdown: 0 | 3 | 5 | 10;
  /** keep a meeting's sound, not only its notes and words */
  keepSound: boolean;
  /** the person said yes to the browser's own recogniser, which sends their voice to its maker */
  browserWords: boolean;
}

export const COUNTDOWNS = [0, 3, 5, 10] as const;
const KEY = "foundation.record";
const FIRST: Choices = { mic: true, sound: true, area: false, words: true, countdown: 3, keepSound: true, browserWords: false };

function read(): Choices {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Choices>;
    const bool = (k: Exclude<keyof Choices, "countdown">) => (typeof v[k] === "boolean" ? v[k] : FIRST[k]);
    return { mic: bool("mic"), sound: bool("sound"), area: bool("area"), words: bool("words"), keepSound: bool("keepSound"), browserWords: bool("browserWords"), countdown: COUNTDOWNS.find((n) => n === v.countdown) ?? FIRST.countdown };
  } catch {
    return FIRST;
  }
}

export function useChoices(): [Choices, (patch: Partial<Choices>) => void] {
  const [now, setNow] = useState(read);
  return [
    now,
    (patch) => {
      const next = { ...now, ...patch };
      setNow(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* a private window forgets it */
      }
    },
  ];
}

/** what will write a recording's words down: Whisper where it is, else the browser's own only on the person's yes */
export const engineFor = (c: Choices, engines: Engine[]): Engine | null =>
  c.words ? (engines.find((e) => e !== "browser") ?? (c.browserWords && engines.includes("browser") ? "browser" : null)) : null;
