import { PORTAL_WIDTH, type CursorSample, type ReplayTimeline } from "@foundation/protocol";

type Rect = { x: number; y: number; w: number; h: number };
export type ReplayScene = {
  w: number;
  h: number;
  room: Rect;
  portals: CursorSample["who"];
  cad?: React.ReactNode;
  compact?: boolean;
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

type Tile = { x: number; y: number; width: number; height: number };

/** Only move an overlapping portal if it fits beside another face at its recorded size. */
function moveOverlappingPortal(tile: Tile, occupied: Tile[], w: number, h: number, gap: number) {
  const { x, y, width, height } = tile;
  const blocked = (left: number, top: number) => occupied.some(t =>
    left < t.x + t.width && left + width > t.x && top < t.y + t.height && top + height > t.y);
  if (!blocked(x, y)) return;
  let best = Infinity;
  function consider(left: number, top: number) {
    if (left < 0 || top < 0 || left + width > w || top + height > h) return;
    const distance = (left - x) ** 2 + (top - y) ** 2;
    if (distance >= best || blocked(left, top)) return;
    tile.x = left;
    tile.y = top;
    best = distance;
  }
  for (const t of occupied) {
    consider(t.x - width - gap, y);
    consider(t.x + t.width + gap, y);
    consider(x, t.y - height - gap);
    consider(x, t.y + t.height + gap);
  }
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
  if (scene.compact) {
    const occupied: Tile[] = tiles.filter(t => !t.mode);
    for (const tile of tiles) if (tile.mode) {
      moveOverlappingPortal(tile, occupied, w, h - strip, gap);
      occupied.push(tile);
    }
  }
  return { tiles, strip };
}

/** One fixed camera for the cards, cursors and live tiles. Pin sizes stay in screen pixels.
 * A tall section can reduce a Huddle to a postage stamp in the timeline’s shallow strip. */
export function frameTake(view: { w: number; h: number }, extent: { w: number; h: number },
  scene: ReplayScene, overview: boolean) {
  const room = scene.room;
  const fit = Math.min(1, view.w / extent.w, view.h / extent.h);
  const close = Math.min(1, (view.w - 16) / room.w, (view.h - 12) / room.h);
  const canFocus = room.w > 0 && room.h > 0 && close > fit * 1.1;
  const focus = canFocus && !overview;
  const scale = focus ? close : fit;
  const centerX = focus ? room.x + room.w / 2 : extent.w / 2;
  const centerY = focus ? room.y + room.h / 2 : extent.h / 2;
  const x = (view.w / 2) - centerX * scale;
  const y = (view.h / 2) - centerY * scale;
  return {
    x, y, scale, canFocus,
    scene: {
      ...scene, ...view, compact: true,
      room: { x: room.x * scale + x, y: room.y * scale + y, w: room.w * scale, h: room.h * scale },
      portals: scene.portals.map(p => ({ ...p, x: (p.x ?? 0) * scale + x, y: (p.y ?? 0) * scale + y })),
    },
  };
}
