/** Choosing a font: each by its own face, the drawing's own first, found by typing. ↑ and ↓ show each on the words before it is kept. */
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "../state/ui";
import { canListFonts, everyFont, hasFont, likelyFonts, OWN_FACE } from "./fonts";
import { Icon } from "./icons";
import { Pop } from "./Pop";
import { wearing } from "./text";

export function FontPop({ from, value, used, onTry, onPick, onShut }: { from: HTMLElement; value: string | undefined; /** the fonts this drawing names */ used: readonly string[]; onTry(font: string | null): void; onPick(font: string): void; onShut(): void }) {
  const [text, setText] = useState("");
  const [all, setAll] = useState(likelyFonts);
  const [at, setAt] = useState<string | null>(value ?? OWN_FACE);
  const list = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => {
    const fits = (n: string) => n.toLowerCase().includes(text.trim().toLowerCase());
    const mine = [...new Set([OWN_FACE, ...used])].filter(fits);
    return [
      { name: "In this drawing", fonts: mine },
      { name: "On this computer", fonts: all.filter((n) => fits(n) && !mine.includes(n)) },
    ].filter((g) => g.fonts.length);
  }, [text, all, used]);
  const rows = groups.flatMap((g) => g.fonts);
  // the one it stands at is in sight, when it opens and as the keys move it
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const key = (e: React.KeyboardEvent) => {
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (e.key === "Escape") return e.stopPropagation(), onShut();
    if (e.key === "Enter" && at && rows.includes(at)) return onPick(at);
    if (!by || !rows.length) return;
    e.preventDefault();
    const next = rows[(Math.max(by > 0 ? -1 : 0, rows.indexOf(at ?? "")) + by + rows.length) % rows.length]!;
    setAt(next);
    onTry(next);
  };
  return (
    <Pop from={from} name="Font" onShut={onShut}>
      <label className="v-search">
        <Icon of="search" />
        <input data-first data-own-esc aria-label="Find a font" placeholder="Find a font" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={key} spellCheck={false} autoComplete="off" />
      </label>
      <div ref={list} className="v-fonts" role="listbox" aria-label="Fonts">
        {groups.map((g) => (
          <div key={g.name} role="group" aria-label={g.name}>
            <h4>{g.name}</h4>
            {g.fonts.map((f) => (
              <button key={f} type="button" role="option" aria-selected={f === at} tabIndex={-1} onClick={() => onPick(f)}>
                <span style={wearing(f)}>{f}</span>
                {!hasFont(f) ? <small><Icon of="warn" />Not on this computer</small> : f === (value ?? OWN_FACE) && <Icon of="check" />}
              </button>
            ))}
          </div>
        ))}
        {!rows.length && (
          <p>
            No font here by that name.{" "}
            {text.trim() && <button type="button" className="v-link" onClick={() => onPick(text.trim())}>Name it “{text.trim()}” anyway</button>}
          </p>
        )}
      </div>
      {canListFonts() && all.length < 200 && (
        <button type="button" className="v-more" onClick={() => void everyFont().then(setAll, () => toast("This browser didn't give the list of fonts", "warn"))}>Every font on this computer</button>
      )}
    </Pop>
  );
}
