import { useEffect, useRef } from "react";
import { getState } from "../state/store";

/** what has its own use for Enter: a field, a button, a menu, a dialog */
const TAKES_ENTER = "input, textarea, select, button, a, summary, [role=menu], [role=dialog], [role=alertdialog], .cm-editor";

/** a picked card is written in with Enter, while nothing else has the keys (a note, a text) */
export function useEnterToEdit(on: boolean, edit: () => void) {
  const now = useRef(edit);
  now.current = edit;
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing || e.defaultPrevented) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.isContentEditable || t.closest(TAKES_ENTER)) || getState().focusLevel !== "object") return;
      e.preventDefault(); // not a new line in the words it opens
      now.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [on]);
}
