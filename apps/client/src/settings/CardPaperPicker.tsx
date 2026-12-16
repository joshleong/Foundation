import { useId } from "react";
import { setCardPaper, useCardPaper, type CardPaper } from "../lib/cardPaper";
import "./cardPaperPicker.css";

const samples = [
  ["grey", "Grey", "Notes"],
  ["blue", "Deep blue", "Table"],
  ["yellow", "Yellow", "Checklist"],
] as const;

export function CardPaperPicker({ value, select }: { value: CardPaper; select: (paper: CardPaper) => void }) {
  const name = useId();
  return <div className="paper-picker" role="radiogroup" aria-label="Card paper">
    {samples.map(([id, label, title]) => (
      <label key={id} className="paper-option">
        <input type="radio" name={name} value={id} checked={value === id} onChange={() => select(id)} />
        <span className="paper-proof" data-sample={id} aria-hidden>
          <span className="paper-proof-name">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              {id === "yellow" ? <path d="m2 4 1.5 1.5L6.5 2m2 2H14M2 11l1.5 1.5 3-3.5m2 2H14"/> :
                id === "blue" ? <><rect x="1.5" y="2" width="13" height="12" rx="2"/><path d="M2 6h12M2 10h12M6 6v8"/></> :
                <><rect x="2.5" y="1.5" width="11" height="13" rx="2"/><path d="M5.5 5h5m-5 3h5m-5 3H8"/></>}
            </svg>
            {title}
          </span>
          <span className="paper-proof-lines"><i /><i /><i /></span>
        </span>
        <span className="paper-label">{label}</span>
      </label>
    ))}
  </div>;
}

export function CardPaperSetting() {
  const value = useCardPaper();
  return <CardPaperPicker value={value} select={setCardPaper} />;
}
