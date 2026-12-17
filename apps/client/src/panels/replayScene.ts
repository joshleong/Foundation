import { PORTAL_WIDTH, type CursorSample, type ReplayTimeline } from "@foundation/protocol";

type Rect = { x: number; y: number; w: number; h: number };
export type ReplayScene = {
  w: number;
  h: number;
  room: Rect;
  portals: CursorSample["who"];
  cad?: React.ReactNode;
};

/** Older takes have names without arrival times. Keep their original roster. */
export function agentsAt(timeline: Pick<ReplayTimeline, "agents" | "events">, at: number) {
  return timeline.agents.filter(name => {
    let present: boolean | undefined;
    for (const e of timeline.events) {
      if (e.by !== name || (e.type !== "agent-in" && e.type !== "agent-out")) continue;
      if (e.at > at) return present ?? e.type === "agent-out";
      present = e.type === "agent-in";
    }
    return present ?? true;
  });
}

/** The camera keeps its decoder and sound when its tile leaves the room. */
export function sceneTiles(scene: ReplayScene, faces: { name: string; agent: boolean }[], presenting: boolean) {
  const { w, h, room, portals } = scene;
  const pins = faces.map(({ name, agent }) => portals.find(p => p.portal && !!p.a === agent && p.n === name));
  const seated = pins.filter(p => !p).length;
  const gap = 4;
  const columns = presenting ? Math.max(1, seated) : Math.max(1, Math.ceil(Math.sqrt(seated)));
  const rows = Math.max(1, Math.ceil(seated / columns));
  const strip = seated && presenting ? Math.min(h / 4, w / columns * 2 / 3) : 0;
  const area = presenting ? { x: 0, y: h - strip, w, h: strip } : room;
  const cellW = area.w / columns;
  const cellH = area.h / rows;
  let seat = 0;
  const tiles = pins.map(p => {
    if (p?.portal && p.x !== undefined && p.y !== undefined) {
      const width = Math.min(p.portal === "pin" ? p.width ?? PORTAL_WIDTH.initial : 96, w / 3, h * 0.6);
      const height = width * 2 / 3;
      const x = p.portal === "pin" ? p.x - width / 2 : p.x + 24;
      const y = p.portal === "pin" ? p.y - height / 2 : p.y - height;
      return { x: Math.max(0, Math.min(w - width, x)), y: Math.max(0, Math.min(h - height, y)), width, height, mode: p.portal };
    }
    const i = seat++;
    return {
      x: area.x + (i % columns) * cellW + gap, y: area.y + Math.floor(i / columns) * cellH + gap,
      width: Math.max(1, cellW - gap * 2), height: Math.max(1, cellH - gap * 2), mode: undefined,
    };
  });
  return { tiles, strip };
}
