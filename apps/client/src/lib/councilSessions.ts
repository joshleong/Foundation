/**
 * A council's sessions in dialog, as the server keeps them (apps/server/src/councilsession.ts; the shape is protocol
 * council.ts). Read again while shown, as the council's conversation is (councilOpen.ts): sooner while one runs.
 */

import { useEffect, useState } from "react";
import { uid, type CouncilCast, type CouncilRole, type CouncilSession } from "@foundation/protocol";

const api = async <T>(path: string, init?: Parameters<typeof import("./api").api>[1]) => (await import("./api")).api<T>(path, init);

export interface SessionPlan {
  cast: CouncilCast;
  /** the runs a whole session takes on this cast, a rework included */
  runs: number;
  maxTurns: number;
}

const EVENT = "foundation:council-sessions";
const BUSY_MS = 2_500;
const QUIET_MS = 15_000;
const running = (s: CouncilSession) => !["done", "stopped", "failed"].includes(s.state);

export function useCouncilSessions(board: string | null, place: string): { sessions: CouncilSession[]; plan: SessionPlan | null } {
  const key = `${board ?? ""}|${place}`;
  const [state, setState] = useState<{ key: string; sessions: CouncilSession[]; plan: SessionPlan | null }>({ key: "", sessions: [], plan: null });
  useEffect(() => {
    if (!board) return;
    let off = false;
    let timer = 0;
    const read = async () => {
      window.clearTimeout(timer);
      let busy = false;
      try {
        const r = await api<{ sessions: CouncilSession[]; plan: SessionPlan }>(`/api/boards/${encodeURIComponent(board)}/council/sessions?place=${encodeURIComponent(place)}`);
        if (off) return;
        busy = r.sessions.some(running);
        setState({ key, sessions: r.sessions, plan: r.plan });
      } catch {
        /* an older server: no sessions */
      }
      if (!off) timer = window.setTimeout(() => void read(), busy ? BUSY_MS : QUIET_MS);
    };
    void read();
    const again = () => void read();
    window.addEventListener(EVENT, again);
    return () => {
      off = true;
      window.clearTimeout(timer);
      window.removeEventListener(EVENT, again);
    };
  }, [board, place, key]);
  return state.key === key ? state : { sessions: [], plan: null };
}

/** the person's one press: the server runs at most `maxTurns` runs on these seats */
export async function startCouncilSession(board: string, place: string, ask: string, maxTurns: number): Promise<CouncilSession> {
  const request_id = `cs_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const r = await api<{ session: CouncilSession }>(`/api/boards/${encodeURIComponent(board)}/council/sessions`, { method: "POST", json: { place, ask, maxTurns, request_id } });
  window.dispatchEvent(new Event(EVENT));
  window.dispatchEvent(new Event("foundation:council-lines"));
  return r.session;
}

export async function stopCouncilSession(board: string, id: string) {
  await api(`/api/boards/${encodeURIComponent(board)}/council/sessions/${encodeURIComponent(id)}/stop`, { method: "POST" });
  window.dispatchEvent(new Event(EVENT));
}

/** what a seat plays on its council */
export async function setSeatRole(board: string, place: string, seat: string, role: CouncilRole) {
  await api(`/api/boards/${encodeURIComponent(board)}/agents/role`, { method: "POST", json: { place, seat, role, request_id: uid("role") } });
}
