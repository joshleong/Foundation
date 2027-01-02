/** T3's agents in the city (the T3 pane's second tab): the thread last opened from here first, and the rest to go to. */
import { useMemo, useState } from "react";
import { AgentPlaceView } from "../city/AgentPlaceView";
import { readCodeSession } from "../shell/CodeSessionRead";
import { openT3At } from "./open";
import { threadSessions, type T3Work } from "./threads";

const busy = (s: { working: boolean; waiting?: boolean }) => Number(s.working || Boolean(s.waiting));
export default function T3InCity({ work, thread }: { work: readonly T3Work[]; thread?: string }) {
  const all = useMemo(() => threadSessions(work, Date.now()).sort((a, b) => busy(b) - busy(a) || b.at - a.at), [work]);
  const [picked, setPicked] = useState(thread);
  const s = all.find((x) => x.id === picked) ?? all[0];
  if (!s) return <p className="tool-note">No threads in T3 this month. Start one, and its agent moves into the city.</p>;
  return (
    <div className="t3-in-city">
      <div className="t3-in-city-head">
        <h2>{s.title}</h2>
        <button type="button" className="f-pill" onClick={() => openT3At(s.id)}>
          Open the thread
        </button>
      </div>
      <AgentPlaceView s={s} others={{ title: "T3’s other agents", sessions: all.filter((x) => x !== s) }} onPick={(x) => (x.own ? setPicked(x.id) : readCodeSession(x))} />
    </div>
  );
}
