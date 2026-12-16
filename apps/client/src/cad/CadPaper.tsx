import { useId, useMemo, useState } from "react";

const papers = { grey: "Grey", blue: "Deep blue", yellow: "Yellow" };
export type CadPaper = keyof typeof papers;
export type PaperChoice = { value: CadPaper; choose: (paper: CadPaper) => void };

/** Like the view angle, the paper belongs to this device. Never write a change to the model or Grid. */
export function useCadPaper(board: string | undefined, card: string): PaperChoice | undefined {
  const key = board && "foundation.cad-paper." + JSON.stringify([board, card]);
  const [picked, setPicked] = useState<{ key: string; value: CadPaper }>();
  return useMemo(() => {
    if (!key) return;
    let value: CadPaper = "grey";
    if (picked?.key === key) value = picked.value;
    else {
      try {
        const saved = localStorage.getItem(key);
        if (saved === "blue" || saved === "yellow") value = saved;
      } catch { /* Private storage. */ }
    }
    return {
      value,
      choose(next: CadPaper) {
        setPicked({ key, value: next });
        try {
          if (next === "grey") localStorage.removeItem(key);
          else localStorage.setItem(key, next);
        } catch { /* The open card keeps its paper. */ }
      },
    };
  }, [key, picked]);
}

/** One tab stop, arrow keys to change paper. Each fullscreen dock has its own radio group. */
export function CadPaperPicker({ value, choose }: PaperChoice) {
  const name = useId();
  return (
    <span className="cad-papers" role="radiogroup" aria-label="CAD paper on this device">
      {(Object.keys(papers) as CadPaper[]).map(id => (
        <input key={id} type="radio" name={name} value={id} aria-label={papers[id]} data-tip={papers[id] + " paper on this device"}
          checked={id === value} onChange={() => choose(id)} />
      ))}
    </span>
  );
}
