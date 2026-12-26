/** An open card's lines: each one shown or hidden, copied with one press, and what they said before. */
import { useEffect, useState } from "react";
import { CopyButton, Sure, when } from "./bits.tsx";
import type { VaultCard, VaultDoor } from "./door.ts";
import { EyeGlyph, FrontGlyph, HideGlyph, PenGlyph, TimeGlyph, TrashGlyph } from "./glyphs.tsx";

/** a secret shown is hidden again by itself */
const SHOWN_FOR = 30_000;

function OneLine({ card, i, door, earlier, onError }: { card: VaultCard; i: number; door: VaultDoor; earlier?: number; onError: (e: unknown) => void }) {
  const f = card.fields[i];
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (shown === null) return;
    const t = window.setTimeout(() => setShown(null), SHOWN_FOR);
    return () => window.clearTimeout(t);
  }, [shown]);
  return (
    <div className="v-line" data-secret={f.secret || undefined}>
      <span className="v-label">{earlier ? when(earlier) : f.label}</span>
      <span className={`v-value${f.secret ? " is-secret" : ""}`}>{f.secret ? (shown ?? (f.set || earlier ? "••••••••••••" : "Empty")) : f.value || "Empty"}</span>
      {f.secret && (f.set || !!earlier) && (
        <button type="button" className="v-round" aria-pressed={shown !== null} aria-label={shown === null ? `Show ${f.label}` : `Hide ${f.label}`} data-tip={shown === null ? "Show" : "Hide"} onClick={() => (shown === null ? void door.reveal(card.id, i, earlier).then(setShown, onError) : setShown(null))}>
          {shown === null ? <EyeGlyph /> : <HideGlyph />}
        </button>
      )}
      {(f.set || !!earlier) && <CopyButton label={`Copy ${f.label}`} onCopy={() => door.copy(card.id, i, earlier)} onError={onError} />}
    </div>
  );
}

export function CardLines({ card, front, door, onEdit, onRemoved, onChanged, onError }: { card: VaultCard; front: boolean; door: VaultDoor; onEdit: () => void; onRemoved: () => void; onChanged: () => void; onError: (e: unknown) => void }) {
  const hidden = card.fields.map((f, i) => ({ f, i })).filter(({ f }) => f.secret);
  return (
    <>
      <div className="v-lines">
        {card.fields.map((_, i) => (
          <OneLine key={`${card.at}.${i}`} card={card} i={i} door={door} onError={onError} />
        ))}
      </div>
      {/* every hidden line: the one that changed may not be the first */}
      {card.earlier.length > 0 && hidden.map(({ f, i: main }) => (
        <details key={main} className="v-earlier">
          <summary>
            <TimeGlyph size={14} />
            {f.label}, {card.earlier.length === 1 ? "the one before" : `the ${card.earlier.length} before`}
          </summary>
          {card.earlier.map((at) => (
            <OneLine key={at} card={card} i={main} door={door} earlier={at} onError={onError} />
          ))}
        </details>
      ))}
      <div className="v-acts">
        <button type="button" className="v-act" onClick={onEdit}>
          <PenGlyph />
          Edit
        </button>
        {!front && (
          <button type="button" className="v-act" onClick={() => void door.front(card.id).then(onChanged, onError)}>
            <FrontGlyph />
            Bring to front
          </button>
        )}
        <Sure label="Remove" sure="Remove it from every copy?" glyph={<TrashGlyph />} onSure={() => void door.remove(card.id).then(onRemoved, onError)} />
      </div>
    </>
  );
}
