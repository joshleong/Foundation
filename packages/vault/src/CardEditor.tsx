/**
 * Making a card, or changing one. What was hidden stays hidden while it is edited: an untouched line is
 * kept by its place in the card, and the page is never given what it says.
 */
import { useState } from "react";
import type { NewLine, VaultCard, VaultDoor } from "./door.ts";
import { CardFace } from "./CardFace.tsx";
import { EyeGlyph, HideGlyph, PlusGlyph, TrashGlyph } from "./glyphs.tsx";
import { LOOKS, lookOf, Mark } from "./looks.tsx";

/** which card to make: a row of small ones */
export function PickLook({ onPick }: { onPick: (look: string) => void }) {
  return (
    <div className="v-looks" role="group" aria-label="What to keep">
      {Object.entries(LOOKS).map(([id, look]) => (
        <button key={id} type="button" className="v-look" data-tint={look.tint} data-look={id} onClick={() => onPick(id)}>
          <Mark look={id} kind={look.kind} size={20} />
          <span>{look.name}</span>
        </button>
      ))}
    </div>
  );
}

type Draft = NewLine & { shown?: boolean };

export function CardEditor({ card, look, door, onSaved, onCancel, onError }: { card: VaultCard | null; look: string; door: VaultDoor; onSaved: (id: string) => void; onCancel: () => void; onError: (e: unknown) => void }) {
  const kind = card?.kind ?? LOOKS[look]!.kind;
  const its = lookOf(look, kind);
  const [title, setTitle] = useState(card?.title ?? "");
  const [lines, setLines] = useState<Draft[]>(() =>
    card ? card.fields.map((f, i) => ({ label: f.label, secret: f.secret, value: f.secret ? null : (f.value ?? ""), keep: i })) : its.lines.map((l) => ({ label: l.label, secret: !!l.secret, value: "", keep: null })),
  );
  const [busy, setBusy] = useState(false);
  const change = (i: number, to: Partial<Draft>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...to } : l)));
  const face: VaultCard = { id: "", kind, look, title: title.trim() || its.name, at: 0, earlier: [], fields: lines.map((l) => ({ label: l.label, secret: l.secret, value: l.secret ? null : l.value, set: l.value === null || l.value !== "" })) };

  return (
    <form
      className="v-edit"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        // a line left without a name or anything in it was never meant
        const fields = lines.filter((l) => l.label.trim() || l.value === null || l.value).map(({ label, secret, value, keep }) => ({ label: label.trim() || "Note", secret, value: value === null ? null : value, keep: value === null ? keep : null }));
        door.save({ id: card?.id ?? null, at: card?.at ?? null, kind, look, title: title.trim() || its.name, fields }).then(onSaved, (err) => {
          setBusy(false);
          onError(err);
        });
      }}
    >
      <div className="v-edit-face">
        <CardFace card={face} />
      </div>
      <label className="v-field">
        <span>Name</span>
        <input autoFocus value={title} maxLength={120} placeholder={its.name} onChange={(e) => setTitle(e.target.value)} />
      </label>
      {lines.map((l, i) => (
        <div key={i} className="v-field">
          <input className="v-field-name" aria-label="What this line is" value={l.label} maxLength={80} placeholder="What it is" onChange={(e) => change(i, { label: e.target.value })} />
          <div className="v-field-row">
            <input
              aria-label={l.label || "Its value"}
              // not type=password: the browser would offer to keep it in its own store
              className={l.secret && !l.shown ? "is-masked" : l.secret ? "is-code" : undefined}
              value={l.value ?? ""}
              placeholder={l.value === null ? "Kept as it is" : ""}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              data-1p-ignore
              data-lpignore="true"
              onChange={(e) => change(i, { value: e.target.value })}
            />
            {l.secret && l.value !== null && (
              <button type="button" className="v-round" aria-label={l.shown ? "Hide what you type" : "Show what you type"} onClick={() => change(i, { shown: !l.shown })}>
                {l.shown ? <HideGlyph /> : <EyeGlyph />}
              </button>
            )}
            <button type="button" className="v-round" aria-label={`Remove the line ${l.label}`} onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}>
              <TrashGlyph />
            </button>
          </div>
        </div>
      ))}
      <div className="v-acts">
        <button type="button" className="v-act" onClick={() => setLines((ls) => [...ls, { label: "", secret: true, value: "", keep: null }])}>
          <PlusGlyph />
          Hidden line
        </button>
        <button type="button" className="v-act" onClick={() => setLines((ls) => [...ls, { label: "", secret: false, value: "", keep: null }])}>
          <PlusGlyph />
          Plain line
        </button>
      </div>
      <div className="v-edit-end">
        <button type="button" className="v-act" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="v-main" disabled={busy}>
          {card ? "Save" : "Add the card"}
        </button>
      </div>
    </form>
  );
}
