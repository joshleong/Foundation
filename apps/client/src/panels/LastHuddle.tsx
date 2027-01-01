/**
 * The last huddle held here, as a sheet of paper under the huddle's name (2026-12-31, Josh: "the last transcript as a
 * physical object laid out below the title, if it's a new meeting than no need"). A press opens the previous huddles.
 */
import { useEffect, useState } from "react";
import { Face } from "../components/Face";
import { api } from "../lib/api";
import { deviceSessions } from "../timeline/deviceHistory";
import type { SavedHuddles } from "../timeline/savedHuddles";
import { lastHuddle, type Held, type LastHuddle } from "./heldHuddle";

/** a huddle that just ended has this long to put its words away before they are asked for */
const SETTLE_MS = 400;

async function heldOn(board: string, portal: string, shared: boolean, signal: AbortSignal): Promise<Held[]> {
  const opts = { signal, cache: "no-store" } as const;
  if (!shared) return (await api<{ sessions: Held[] }>(`/api/huddles/${encodeURIComponent(portal)}?board=${encodeURIComponent(board)}`, opts)).sessions;
  const { sessions } = await api<SavedHuddles>(`/api/grids/${encodeURIComponent(board)}/huddle-history`, opts);
  const mine = await deviceSessions(board).catch(() => []);
  return [...sessions, ...mine].filter((s) => s.huddle_id === portal && s.board_id === board);
}

/** read once it is looked at, and again when another huddle ends. `shared`: this grid's huddles are kept in its history */
export function useLastHuddle(board: string, portal: string, { ask, ended, shared }: { ask: boolean; ended?: number | null; shared: boolean }): LastHuddle | null {
  const [last, set] = useState<LastHuddle | null>(null);
  const [saved, again] = useState(0);
  useEffect(() => {
    const refresh = () => again((n) => n + 1);
    window.addEventListener("foundation:huddle-saved", refresh);
    return () => window.removeEventListener("foundation:huddle-saved", refresh);
  }, []);
  useEffect(() => {
    if (!ask || (!ended && !saved)) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      heldOn(board, portal, shared, ctrl.signal).then(
        (held) => { if (!ctrl.signal.aborted) set(lastHuddle(held)); },
        () => {}, // what can't be read isn't shown: the previous huddles page says why
      );
    }, SETTLE_MS);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [ask, ended, shared, board, portal, saved]);
  return last;
}

const MOST_FACES = 5;

export function LastHuddleSheet({ last, when, long, open }: { last: LastHuddle; when: string; long: string; open?: () => void }) {
  const more = last.people.length - MOST_FACES;
  return <button type="button" className="last-huddle" data-far-rest data-last-huddle={last.id} data-stack={last.before ? "" : undefined}
    onClick={open} disabled={!open} aria-label={`Last huddle, ${when}: open previous huddles`}>
    <span className="last-huddle-head">
      <span><b>Last huddle</b> {when} · {long}</span>
      <span className="last-huddle-faces" role="img" aria-label={"With " + last.people.join(", ")}>
        {last.people.slice(0, MOST_FACES).map((name) => <Face key={name} who={{ kind: "person", name }} size={22} tip={false} />)}
        {more > 0 && <small>+{more}</small>}
      </span>
    </span>
    {last.said.map((t, i) => <span key={i} className={"last-huddle-turn" + (t.agent ? " is-agent" : "")}><b>{t.speaker}</b> {t.text}</span>)}
    {last.lines > last.said.length && <small className="last-huddle-more">{last.lines} lines in all</small>}
  </button>;
}
