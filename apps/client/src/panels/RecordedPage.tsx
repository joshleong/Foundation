/**
 * A page card with a recording of itself (2026-12-23; protocol loops.ts). At rest it plays the recording and says
 * so; the page behind it isn't loaded at all. A person's press (the same "use" as any card's, lib/cardUse.ts) loads
 * the page underneath, and the recording fades away once the page has come. Leaving it brings the recording back at
 * once and lets the page go a little later, so a quick return finds it as it was. A page that doesn't come leaves
 * the recording playing, and the card says why.
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { PageLoop } from "@foundation/protocol";
import { LoopFace } from "../components/LoopFace";
import { putInUse, releaseCard } from "../lib/cardUse";
import type { PanelMeta } from "../state/store";
import { useUi } from "../state/ui";

/** how a page someone asked for is getting on */
export type PageWord = { state: "opening" } | { state: "live" } | { state: "failed"; why: string };
/** a page tells the recording over it how it is getting on; given only when a person has asked for the page */
export type OnPage = (word: PageWord) => void;

/** a page nobody is using any more is kept this long */
const LEAVE_MS = 10_000;
/** why it didn't open stays up this long */
const WHY_MS = 15_000;

/** "Recorded 23 Dec", with the year when it isn't this one */
export function recordedWords(at: number, now = Date.now()): string {
  const d = new Date(at);
  const year = d.getFullYear() !== new Date(now).getFullYear();
  return `Recorded ${d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) })}`;
}

export function RecordedPage({ panel, loop, page }: { panel: PanelMeta; loop: PageLoop; page(onPage: OnPage): ReactNode }) {
  const engaged = useUi().engaged === panel.id;
  const [mounted, setMounted] = useState(false);
  const [word, setWord] = useState<PageWord | null>(null);
  const failed = word?.state === "failed" ? word.why : null;
  const live = engaged && word?.state === "live";

  useEffect(() => {
    if (engaged) {
      setWord((w) => (w?.state === "live" ? w : { state: "opening" }));
      setMounted(true);
      return;
    }
    const t = setTimeout(() => {
      setMounted(false);
      setWord((w) => (w?.state === "failed" ? w : null));
    }, LEAVE_MS);
    return () => clearTimeout(t);
  }, [engaged]);

  const onPage = useCallback<OnPage>((w) => setWord(w), []);
  useEffect(() => {
    if (failed === null) return;
    setMounted(false);
    releaseCard();
    const t = setTimeout(() => setWord(null), WHY_MS);
    return () => clearTimeout(t);
  }, [failed]);

  return (
    <div className={`recorded-page${live ? " is-live" : ""}`} data-recorded={live ? "live" : failed !== null ? "failed" : engaged ? "opening" : "rest"}>
      {mounted && (
        <div className="recorded-page-live" inert={!live}>
          {page(onPage)}
        </div>
      )}
      <div className="recorded-page-loop" inert={live}>
        <LoopFace id={panel.id} file={loop.file} still={loop.still} name={`${panel.name}, ${recordedWords(loop.at).toLowerCase()}`} from="top" active={!live} />
        <RecordedPill at={loop.at} state={failed !== null ? "failed" : engaged ? "opening" : "rest"} why={failed ?? undefined} name={panel.name} onUse={() => putInUse(panel.id)} />
      </div>
    </div>
  );
}

/** what the card is: a recording and from when, that a press opens the page, that it is opening, or why it didn't */
export function RecordedPill({ at, state, why, name, onUse }: { at: number; state: "rest" | "opening" | "failed"; why?: string; name: string; onUse?(): void }) {
  const when = recordedWords(at);
  return (
    <button
      type="button"
      className={`recorded-pill is-${state}`}
      aria-label={state === "opening" ? `Opening ${name}` : `${why ? `${why}. ` : ""}${when}. Use ${name} live`}
      aria-busy={state === "opening"}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (state !== "opening") onUse?.();
      }}
      data-recorded-use
    >
      {state === "opening" ? (
        <span>Opening the live page…</span>
      ) : (
        <>
          {why && <span className="recorded-pill-why">{why}</span>}
          <span>
            {when}
            <span className="recorded-pill-more"> · {why ? "press to try again" : "press to use it live"}</span>
          </span>
        </>
      )}
    </button>
  );
}
