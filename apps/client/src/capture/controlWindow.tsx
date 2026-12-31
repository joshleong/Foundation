/**
 * The window what Control says comes up in (control.html): at the main screen's bottom left, over the taskbar
 * (2026-12-30, Josh: "notifications from the bottom left task bar comes up if it's providing direct feedback").
 * It takes no keyboard, is kept out of what Control sees, and goes by itself after a while unless the pointer is
 * on it. While Control's section is open in the clipboard the words are read there, and this stays away
 * (src-tauri/src/control.rs).
 */
import "@foundation/ui/tokens.css";
import "../shell/shell.css";
import "./capture.css";
import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { initNight } from "@foundation/ui";
import { controlNote, controlStop } from "./control";
import { spoken, type Run } from "./controlRun";
import { ControlNote } from "./ControlNote";
import { onShell, showClipboardWindow } from "./shell";

initNight();

/** as long as it takes to read, and never gone at a glance */
const readFor = (text: string) => Math.min(20_000, 6_000 + text.length * 50);

function NoteWindow() {
  const [run, setRun] = useState<Run | null>(null);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // every word that was shown, or sent away: a question comes between two of them
  const told = useRef(new Set<string>());
  useEffect(() => {
    let off = () => {};
    let gone = false;
    const hear = (r: Run) => {
      const words = spoken(r);
      const now = `${r.id}.${words?.key ?? ""}`;
      if (words && !told.current.has(now)) {
        told.current.add(now);
        setRun(r);
      } else {
        // the same words, but it may have ended since; a question that was answered goes
        setRun((was) => (was?.id !== r.id ? was : was.asks && !r.asks ? null : r));
      }
    };
    void onShell<Run>("control", hear).then((stop) => (gone ? stop() : (off = stop)));
    return () => {
      gone = true;
      off();
    };
  }, []);
  const words = run && spoken(run);
  const key = run && words ? `${run.id}.${words.key}.${run.state}` : "";
  useLayoutEffect(() => {
    // it isn't up: the words are being read in the clipboard, and are not said again when that is put away
    void controlNote(key ? box.current!.offsetHeight : 0).then((up) => !up && setRun((was) => (was === run ? null : was)), () => {});
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // a question waits for its answer
    if (!key || held || run?.asks) return;
    const t = window.setTimeout(() => setRun(null), readFor(words!.text));
    return () => window.clearTimeout(t);
  }, [key, held]); // eslint-disable-line react-hooks/exhaustive-deps
  const away = () => (setHeld(false), setRun(null));
  return (
    <div ref={box} className="ct-up-room" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      {run && <ControlNote run={run} onOpen={() => (void showClipboardWindow(true, "control"), away())} onStop={() => void controlStop()} onAway={away} />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <NoteWindow />
  </StrictMode>,
);
