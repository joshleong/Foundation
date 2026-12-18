import { useId, useMemo, useState } from "react";
import { useCardPaper, type CardPaper } from "../lib/cardPaper";

const papers = { grey: "Grey", blue: "Deep blue", yellow: "Yellow" };
export type CadPaper = CardPaper;
export type PaperChoice = {
  value: CadPaper;
  choose: (paper: CadPaper) => void;
  /** The isolated specimens on the design page have no device preference. */
  following?: boolean;
  reset?: () => void;
};

/** Like the view angle, the paper belongs to this device. Never write a change to the model or Grid. */
export function useCadPaper(board: string | undefined, card: string): PaperChoice | undefined {
  const key = board && "foundation.cad-paper." + JSON.stringify([board, card]);
  const device = useCardPaper(!!key);
  const [picked, setPicked] = useState<{ key: string; value?: CadPaper }>();
  return useMemo(() => {
    if (!key) return;
    let value: CadPaper | undefined;
    if (picked?.key === key) value = picked.value;
    else {
      try {
        const saved = localStorage.getItem(key);
        if (saved === "grey" || saved === "blue" || saved === "yellow") value = saved;
      } catch { /* Private storage. */ }
    }
    const choose = (next?: CadPaper) => {
      setPicked({ key, value: next });
      try {
        if (next) localStorage.setItem(key, next);
        else localStorage.removeItem(key);
      } catch { /* The open card keeps its paper. */ }
    };
    return { value: value ?? device, following: !value, choose, reset: () => choose() };
  }, [key, picked, device]);
}

/** One tab stop, arrow keys to change paper. Each fullscreen dock has its own radio group. */
export function CadPaperPicker({ value, choose, following, reset }: PaperChoice) {
  const name = useId();
  const options = Object.keys(papers) as CadPaper[];
  return (
    <>
      <label className="cad-paper-compact" data-tip={`Paper · ${following ? "Follow device" : papers[value]}`}>
        <select aria-label="CAD paper on this device" value={following ? "device" : value} onChange={e => {
          const selected = options.find(id => id === e.target.value);
          if (selected) choose(selected);
          else reset?.();
        }}>
          {reset && <option value="device">Follow device</option>}
          {options.map(id => <option key={id} value={id}>{papers[id]}</option>)}
        </select>
      </label>
      <span className="cad-papers" role="radiogroup" aria-label="CAD paper on this device">
        {reset && (
          <label className="cad-paper-default" data-tip="Follow the device’s card paper">
            <input type="radio" name={name} value="device" aria-label="Follow device" checked={following} onChange={reset} />
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2.5 6a5.8 5.8 0 1 1 .5 5M2.5 2.5V6H6" />
            </svg>
          </label>
        )}
        {options.map(id => (
          <input key={id} type="radio" name={name} value={id} aria-label={papers[id]} data-tip={papers[id] + " paper on this device"}
            checked={!following && id === value} onChange={() => choose(id)} />
        ))}
      </span>
    </>
  );
}
