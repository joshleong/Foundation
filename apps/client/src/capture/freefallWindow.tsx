/**
 * The window what Freefall says comes up in (freefall.html): at the main screen's bottom left, over the taskbar
 * (2026-12-30, Josh: "notifications from the bottom left task bar comes up if it's providing direct feedback").
 * It takes no keyboard, is kept out of what Freefall sees, and goes by itself after a while unless the pointer is
 * on it. While Freefall's section is open in the clipboard the words are read there, and this stays away
 * (src-tauri/src/freefall.rs).
 */
import "@foundation/ui/tokens.css";
import "../shell/shell.css";
import "./capture.css";
import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { initNight } from "@foundation/ui";
import { freefallNote, freefallStop } from "./freefall";
import { spoken, type Run } from "./freefallRun";
import { FreefallNote } from "./FreefallNote";
import { onShell, showClipboardWindow } from "./shell";

initNight();

/** as long as it takes to read, and never gone at a glance */
const readFor = (text: string) => Math.min(20_000, 6_000 + text.length * 50);

function NoteWindow() {
  const [run, setRun] = useState<Run | null>(null);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // the last words that were shown, or sent away
  const told = useRef("");
  useEffect(() => {
    let off = () => {};
    let gone = false;
    const hear = (r: Run) => {
      const words = spoken(r);
      const now = `${r.id}.${words?.count ?? 0}`;
      if (words && now !== told.current) {
        told.current = now;
        setRun(r);
      } else {
        // the same words, but it may have ended since
        setRun((was) => (was?.id === r.id ? r : was));
      }
    };
    void onShell<Run>("freefall", hear).then((stop) => (gone ? stop() : (off = stop)));
    return () => {
      gone = true;
      off();
    };
  }, []);
  const words = run && spoken(run);
  const key = run && words ? `${run.id}.${words.count}.${run.state}` : "";
  useLayoutEffect(() => {
    // it isn't up: the words are being read in the clipboard, and are not said again when that is put away
    void freefallNote(key ? box.current!.offsetHeight : 0).then((up) => !up && setRun((was) => (was === run ? null : was)), () => {});
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!key || held) return;
    const t = window.setTimeout(() => setRun(null), readFor(words!.text));
    return () => window.clearTimeout(t);
  }, [key, held]); // eslint-disable-line react-hooks/exhaustive-deps
  const away = () => (setHeld(false), setRun(null));
  return (
    <div ref={box} className="ff-up-room" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      {run && <FreefallNote run={run} onOpen={() => (void showClipboardWindow(true, "freefall"), away())} onStop={() => void freefallStop()} onAway={away} />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <NoteWindow />
  </StrictMode>,
);
