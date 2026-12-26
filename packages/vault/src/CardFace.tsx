/** A card's face: its mark and name in the head (all the stack shows of it), and under it what a card like that has on it. */
import type { ReactNode } from "react";
import type { VaultCard } from "./door.ts";
import { lookOf, Mark } from "./looks.tsx";

const DOTS = "•••• •••• ••••";

/** the drawn part, by what the card is for: a chip, a screen and its vents, a phone, a ticket's torn edge */
function Drawn({ card }: { card: VaultCard }) {
  switch (card.kind) {
    case "key":
      return (
        <svg className="vc-chip" viewBox="0 0 44 34" aria-hidden>
          <rect x="1" y="1" width="42" height="32" rx="6" />
          <path d="M1 12h13v10H1M43 12H30v10h13M14 12c0-6 2-11 8-11s8 5 8 11v10c0 6-2 11-8 11s-8-5-8-11z" />
        </svg>
      );
    case "computer":
      return (
        <svg className="vc-vents" viewBox="0 0 120 60" aria-hidden>
          {Array.from({ length: 5 }, (_, r) => Array.from({ length: 12 }, (_, c) => <circle key={`${r}.${c}`} cx={5 + c * 10} cy={8 + r * 11} r="2" />))}
        </svg>
      );
    case "phone":
      return (
        <svg className="vc-phone" viewBox="0 0 74 120" aria-hidden>
          <rect x="1.500" y="1.500" width="71" height="140" rx="14" />
          <rect x="25" y="9" width="24" height="7" rx="3.500" className="is-solid" />
        </svg>
      );
    default:
      return null;
  }
}

export function CardFace({ card, action }: { card: VaultCard; action?: ReactNode }) {
  const look = lookOf(card.look, card.kind);
  const secret = card.fields.find((f) => f.secret && f.set);
  const plain = card.fields.find((f) => !f.secret && f.value);
  return (
    <div className="vc" data-tint={look.tint} data-kind={card.kind}>
      <span className="vc-ghost" aria-hidden>
        <Mark look={card.look} kind={card.kind} size={150} />
      </span>
      <Drawn card={card} />
      <div className="vc-head">
        <span className="vc-mark">
          <Mark look={card.look} kind={card.kind} size={18} />
        </span>
        <span className="vc-name">
          <b>{card.title}</b>
          {card.title !== look.name && <i>{look.name}</i>}
        </span>
        {action}
      </div>
      <div className="vc-foot" aria-hidden>
        <span className="vc-dots">{secret ? DOTS : ""}</span>
        <span className="vc-plain">{plain?.value ?? secret?.label ?? ""}</span>
      </div>
    </div>
  );
}
