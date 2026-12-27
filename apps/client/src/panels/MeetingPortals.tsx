import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PORTAL_WIDTH, type MeetingPortal, type Mood } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { CadPreview } from "../cad/CadPreview";
import { MODEL_EXT, type Model } from "../cad/model";
import { meetingSeats, useRoster, type RosterCharacter } from "../characters/roster";
import { openContextMenu } from "../components/ContextMenu";
import "../components/rim-glow.css";
import "../lib/rimGlow";
import { agentPortalId, type HuddleRoom, useJoinedRoom, useRoom } from "../lib/huddle";
import { dragLean } from "../lib/pickupMath";
import { prefersReducedMotion, presets, Spring2D } from "../physics/spring";
import { useActiveBoard } from "../shell/Presence";
import { camera, onCamera, toWorld } from "../state/camera";
import { isPanel, requestSnap, useSection, type PanelMeta } from "../state/store";
import { floorInsets } from "../state/ui";
import { CallVideo, meetingMood } from "./HuddleCall";
import { MicOffGlyph } from "./callGlyphs";
import { SelfCameraPill } from "./CameraAim";
import { MeetingAvatar } from "./MeetingAgents";
import { Standing } from "./Standing";
import "./meetingPortals.css";

type Mode = MeetingPortal["mode"];
type Face = {
  name: string; color?: string; stream?: MediaStream | null; muted?: boolean; self?: boolean;
  agent?: { character?: RosterCharacter; mood: Mood; voiceLevel?: () => number };
};

export function PortalFace({ face, mode }: { face: Face; mode: Mode }) {
  const agent = face.agent;
  return (
    <span className={`meeting-portal huddle-tile${face.self ? " is-self" : ""}${agent ? " is-agent" : ""}${agent?.mood === "talking" ? " is-talking" : ""}`} data-size={mode}>
      {agent ? <MeetingAvatar name={face.name} {...agent} /> :
        face.stream ? <CallVideo stream={face.stream} muted /> : <Standing name={face.name} />}
      <span className="meeting-portal-name">
        {face.muted && <MicOffGlyph />}
        <span>{face.name}</span>
      </span>
    </span>
  );
}

export function PortalSpecimen() {
  const chars = meetingSeats(useRoster(), ["Piper", "Sage"]);
  return (
    <>
      <p className="chat-demo-cap">On the grid · pinned and following a cursor</p>
      <div className="meeting-portal-example">
        <span className="meeting-tile-example huddle-tile">
          <Standing name="Ada Lovelace" />
          <DragHint />
        </span>
        <span className="meeting-flight is-example">
          <PortalFace mode="pin" face={{ name: "Ada Lovelace", color: "var(--color-pulse)" }} />
          <ResizeGrips label="Ada Lovelace" />
        </span>
        <PortalFace mode="pin" face={{ name: "Sage", agent: { character: chars.Sage, mood: "talking" } }} />
        <PortalFace mode="follow" face={{ name: "Kai Moreno", muted: true, color: "var(--color-moss)" }} />
      </div>
    </>
  );
}

export function MeetingCad({ card, model }: { card: Pick<PanelMeta, "id" | "name" | "fileId">; model?: Model }) {
  return <div className="meeting-cad" data-meeting-cad={card.id}>
    <CadPreview key={card.fileId ?? card.id} url={card.fileId ? `/files/${card.fileId}` : ""} name={card.name} model={model} />
    <span className="meeting-cad-name">{card.name}</span>
  </div>;
}

export function CadControl({ room, section }: { room: HuddleRoom; section: string }) {
  const { cad, sharing } = useRoom(room);
  const { objects, pinned, host } = useSection(section);
  if (cad) return <button type="button" className="f-pill" onClick={() => room.presentCad(null)}>Hide CAD</button>;
  if (sharing) return null;
  const cards = [...objects, pinned, host].filter((o): o is PanelMeta =>
    !!o && isPanel(o) && o.panel === "file" && !!o.fileId && MODEL_EXT.test(o.name));
  if (!cards.length) return null;
  return <button type="button" className="f-pill" aria-haspopup={cards.length > 1 ? "menu" : undefined}
    data-tip="Show a model from this section to the room" onClick={(e) => {
      if (cards.length === 1) return room.presentCad(cards[0].id);
      const el = e.currentTarget;
      const b = el.getBoundingClientRect();
      const focus = () => el.focus({ preventScroll: true });
      openContextMenu(b.left, b.bottom, cards.map((card) => ({
        label: card.name, action: () => { room.presentCad(card.id); focus(); },
      })), { kind: "Show CAD", el, onDismiss: focus });
    }}>Show CAD</button>;
}

const ownerOf = (room: HuddleRoom, agent?: string) =>
  `[data-room="${CSS.escape(room.huddleId)}"]${agent ? `[data-agent="${CSS.escape(agent)}"]` : ":not([data-agent])"}`;

function placementMenu(room: HuddleRoom, el: HTMLButtonElement, agent?: string) {
  const b = el.getBoundingClientRect();
  const huddle = el.closest(".huddle-body")?.getBoundingClientRect();
  const stage = huddle ?? b;
  const width = room.portalOf(agent ? agentPortalId(agent) : undefined)?.width ?? outWidth(huddle);
  const half = width / 2 + 16;
  const f = floorInsets();
  const right = camera.width - f.right;
  const left = stage.left - camera.left;
  const end = stage.right - camera.left;
  const x = Math.max(f.left + half, Math.min(right - half, right - end >= left - f.left ? end + half : left - half));
  const seats = room.snapshot().agents;
  const row = agent ? seats.findIndex((s) => s.name === agent) - (seats.length - 1) / 2 : 0;
  const y = Math.max(f.top + width / 3 + 16, Math.min(camera.height - f.bottom - width / 3 - 16, stage.top - camera.top + stage.height / 2 + row * (width / 1.5 + 16)));
  const mode = room.portalOf(agent ? agentPortalId(agent) : undefined)?.mode;
  const focus = () => el.focus({ preventScroll: true });
  const owner = ownerOf(room, agent);
  const focusFace = (selector: string) => requestAnimationFrame(() =>
    document.querySelector<HTMLButtonElement>(selector + owner)?.focus({ preventScroll: true }));
  openContextMenu(b.left, b.bottom, [
    { label: "Place on grid", hint: "Arrows move · + / − resize", action: () => {
      room.setPortal({ mode: "pin", ...toWorld(x, y), width }, agent);
      focusFace(agent ? '[data-meeting-portal="agent"]' : '[data-meeting-portal="me"]');
    } },
    ...(agent ? [] : [{ label: "Follow my cursor", disabled: mode === "follow", action: () => {
      room.setPortal({ mode: "follow", ...toWorld(b.left - camera.left, b.top - camera.top) });
      focus();
    } }]),
    { label: "Return to room", disabled: !mode, action: () => {
      room.setPortal(null, agent);
      if (el.matches(".meeting-floating")) focusFace(".meeting-drag-handle");
      else focus();
    } },
  ], { kind: agent ? "Agent" : "My portal", name: agent, el, onDismiss: focus });
}

export function PortalControls({ room }: { room: HuddleRoom }) {
  const view = useRoom(room);
  const mode = room.portalOf()?.mode;
  return (
    <button type="button" className={`huddle-ctl${mode ? " is-on" : ""}`} disabled={view.status !== "live"}
      aria-haspopup="menu" aria-label="Move my portal" data-tip={mode === "follow" ? "Following your cursor · Move my portal" : "Move my portal"}
      onClick={(e) => placementMenu(room, e.currentTarget)}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
        <path d="M5 12H3a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 3 2h9a1.5 1.5 0 0 1 1.5 1.5V7M7 6l7.5 4-3.5 1.2L9.5 15Z" />
      </svg>
    </button>
  );
}

function DragHint() {
  return <span className="meeting-drag-hint" data-far-rest aria-hidden>
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
      {[2, 6, 10].map((y) => <g key={y}><circle cx="4" cy={y} r="1.25" /><circle cx="8" cy={y} r="1.25" /></g>)}
    </svg>
    <span>Drag to grid</span>
  </span>;
}

/** A click, Enter or Space opens the same choices as the toolbar. */
export function PortalHandle({ room, agent }: { room: HuddleRoom; agent?: string }) {
  const view = useRoom(room);
  const handlers = usePortalDrag(room, "tile", agent);
  return <button type="button" className="meeting-drag-handle" data-room={room.huddleId} data-agent={agent} data-touch-own disabled={view.status !== "live"}
    aria-label={agent ? `Drag ${agent} to the grid` : "Drag my video to the grid"} aria-haspopup="menu" {...handlers}>
    <DragHint />
  </button>;
}

type PortalDrag = {
  id: number; x: number; y: number; dx: number; dy: number;
  start: MeetingPortal | null;
  edge?: string;
  origin: HTMLElement | null;
  bounds?: DOMRect;
  seat?: HTMLElement | null;
  held?: HTMLElement | null;
  lift?: Spring2D;
};

const limitWidth = (width: number) => Math.max(PORTAL_WIDTH.min, Math.min(PORTAL_WIDTH.max, Math.round(width)));

/** A video is pulled out at about a third of the huddle it came from, as that is drawn now (2026-12-26, Josh: "a bit larger
 * proportional to the container it was pulled out of"), and never smaller than it always was. */
const OUT_SHARE = 0.36, OUT_MAX = 360;
const outWidth = (room?: { width: number } | null) => limitWidth(Math.max(PORTAL_WIDTH.initial, Math.min(OUT_MAX, (room?.width ?? 0) * OUT_SHARE)));

/** Pin size is measured on glass. Keep the opposite edge or corner fixed at any Grid zoom. */
function stretch(p: MeetingPortal, edge: string, dx: number, dy: number): MeetingPortal {
  const before = p.width ?? PORTAL_WIDTH.initial;
  const x = edge.includes("e") ? 1 : edge.includes("w") ? -1 : 0;
  const y = edge.includes("s") ? 1 : edge.includes("n") ? -1 : 0;
  // Project a corner drag onto the 3:2 diagonal. An edge uses only its own axis.
  const change = x && y ? (x * dx * 3 + y * dy * 2) * 3 / 13 : x * dx + y * dy * 1.5;
  const width = limitWidth(before + change);
  const delta = (width - before) / camera.scale;
  return { ...p, x: p.x + x * delta / 2, y: p.y + y * delta / 3, width };
}

type Gestures = React.ButtonHTMLAttributes<HTMLButtonElement>;

const sides = { se: "bottom right", sw: "bottom left", nw: "top left", ne: "top right",
  e: "right", s: "bottom", w: "left", n: "top" };

function ResizeGrips({ label, handlers }: { label: string; handlers?: Gestures }) {
  return <>
    <i className="rim-glow" aria-hidden />
    {Object.entries(sides).map(([dir, side]) =>
      <button key={dir} type="button" className={`meeting-resize ${dir.length === 2 ? "map-resize" : "frame-edge is-" + dir}`}
        data-dir={dir} data-touch-own role="slider" aria-label={`Resize ${label}${dir === "se" ? "" : " from " + side}`}
        aria-valuemin={PORTAL_WIDTH.min} aria-valuemax={PORTAL_WIDTH.max} aria-valuenow={PORTAL_WIDTH.initial}
        tabIndex={dir === "se" ? 0 : -1} disabled={!handlers} {...handlers} />)}
  </>;
}

function overRoom(d: PortalDrag, x: number, y: number) {
  const r = d.bounds;
  return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

// Re-grabbing a settling face takes over its spring. The pointer always owns the centre.
const lifts = new WeakMap<HTMLElement, Spring2D>();

function preview(d: PortalDrag, owner: string, x: number, y: number) {
  if (!d.held) {
    d.held = document.querySelector<HTMLElement>(`.meeting-floating${owner}:enabled`)?.parentElement;
    if (!d.held) return;
    d.seat = d.origin?.querySelector<HTMLElement>(".meeting-drag-handle" + owner)?.closest<HTMLElement>(".huddle-tile");
    d.held.dataset.held = "";
    const tile = d.held.querySelector<HTMLElement>(".meeting-portal")!;
    const current = lifts.get(tile);
    if (prefersReducedMotion()) current?.set(x, 1);
    else if (current) {
      current.set(d.x, current.y.value);
      d.lift = current;
    } else {
      const lift = new Spring2D(d.x, 1, presets.drag);
      lift.onChange((at, scale) => {
        tile.style.transform = scale === 1 && at === lift.x.goal ? "" : `scale(${scale}) rotate(${dragLean(lift.x.goal - at)}deg)`;
      });
      lifts.set(tile, lift);
      d.lift = lift;
    }
  }
  const dock = overRoom(d, x, y);
  d.origin?.toggleAttribute("data-portal-drop", dock);
  d.seat?.toggleAttribute("data-portal-seat", dock);
  d.held.toggleAttribute("data-docking", dock);
  d.lift?.to(x, dock ? 0.82 : 1.025);
}

function release(d: PortalDrag) {
  d.origin?.removeAttribute("data-portal-drop");
  d.seat?.removeAttribute("data-portal-seat");
  d.held?.removeAttribute("data-docking");
  d.held?.removeAttribute("data-held");
  d.lift?.to(d.lift.x.goal, 1);
}

/** A new portal centres on the pointer. A pinned one keeps its original grab point. */
function usePortalDrag(room: HuddleRoom, from: "tile" | "pin" | null, agent?: string): Gestures {
  const drag = useRef<PortalDrag | null>(null);
  const moved = useRef(false);
  useLayoutEffect(() => () => {
    if (drag.current) release(drag.current);
    drag.current = null;
  }, [room, from]);
  const cancel = () => {
    const d = drag.current;
    drag.current = null;
    if (d && moved.current) {
      release(d);
      room.setPortal(d.start, agent);
    }
  };
  if (!from) return {};
  return {
    onPointerDown(e) {
      if (e.button !== 0 || !e.isPrimary || drag.current) return;
      const start = room.portalOf(agent ? agentPortalId(agent) : undefined) ?? null;
      const pos = from === "pin" && start;
      e.stopPropagation();
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      moved.current = false;
      const origin = document.querySelector<HTMLElement>(`[data-panel-id="${CSS.escape(room.huddleId)}"] .meeting-stack`);
      drag.current = {
        id: e.pointerId, x: e.clientX, y: e.clientY, start,
        dx: pos ? e.clientX - camera.left - camera.x - pos.x * camera.scale : 0,
        dy: pos ? e.clientY - camera.top - camera.y - pos.y * camera.scale : 0,
        edge: e.currentTarget.dataset.dir,
        origin, bounds: origin?.getBoundingClientRect(),
      };
    },
    onPointerMove(e) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!moved.current && Math.hypot(dx, dy) < 4) return;
      moved.current = true;
      if (d.edge && d.start) return room.setPortal(stretch(d.start, d.edge, dx, dy), agent);
      room.setPortal({ mode: "pin", ...toWorld(e.clientX - camera.left - d.dx, e.clientY - camera.top - d.dy), width: d.start?.width ?? outWidth(d.bounds) }, agent);
      preview(d, ownerOf(room, agent), e.clientX, e.clientY);
    },
    onPointerUp(e) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const f = floorInsets();
      const x = e.clientX - camera.left, y = e.clientY - camera.top;
      if (!d.edge && (x < f.left || x > camera.width - f.right || y < f.top || y > camera.height - f.bottom)) return cancel();
      drag.current = null;
      if (!moved.current || d.edge) return;
      release(d);
      d.bounds = d.origin?.getBoundingClientRect();
      if (overRoom(d, e.clientX, e.clientY)) {
        room.setPortal(null, agent);
        d.origin?.querySelector<HTMLButtonElement>(".meeting-drag-handle" + ownerOf(room, agent))?.focus({ preventScroll: true });
      }
    },
    onLostPointerCapture: cancel,
    onPointerCancel: cancel,
    onKeyDown(e) {
      if (e.key === "Escape" && drag.current) {
        e.stopPropagation();
        e.preventDefault();
        cancel();
        return;
      }
      if (from !== "pin" || e.ctrlKey || e.metaKey || e.altKey) return;
      const p = room.portalOf(agent ? agentPortalId(agent) : undefined);
      if (!p || drag.current) return;
      const step = e.shiftKey ? 32 : 8;
      const width = p.width ?? PORTAL_WIDTH.initial;
      const more = e.key === "+" || e.key === "=";
      const less = e.key === "-" || e.key === "_";
      if (more || less || e.currentTarget.dataset.dir) {
        let next: number;
        if (more || e.key === "ArrowRight" || e.key === "ArrowUp") next = width + step;
        else if (less || e.key === "ArrowLeft" || e.key === "ArrowDown") next = width - step;
        else if (e.key === "Home") next = PORTAL_WIDTH.min;
        else if (e.key === "End") next = PORTAL_WIDTH.max;
        else return;
        e.preventDefault();
        e.stopPropagation();
        room.setPortal({ ...p, width: limitWidth(next) }, agent);
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        e.stopPropagation();
        const dist = step / camera.scale;
        const x = p.x + (e.key === "ArrowRight" ? dist : e.key === "ArrowLeft" ? -dist : 0);
        const y = p.y + (e.key === "ArrowDown" ? dist : e.key === "ArrowUp" ? -dist : 0);
        room.setPortal({ ...p, x, y }, agent);
      }
    },
    onClick(e) {
      if (!e.currentTarget.dataset.dir && (!e.detail || !moved.current)) placementMenu(room, e.currentTarget, agent);
    },
  };
}

/** Read the rendered face once on demand. This includes the cursor offset at the
 * viewer's zoom. Never move the shared pin or subscribe the camera to a peer. */
export function findPortal(room: HuddleRoom, id: string) {
  if (!room.portalOf(id)) return;
  return () => {
    const el = document.querySelector<HTMLButtonElement>(
      `.meeting-floating[data-room="${CSS.escape(room.huddleId)}"][data-portal-id="${CSS.escape(id)}"]`,
    );
    if (!el) return;
    const r = el.getBoundingClientRect();
    const f = floorInsets();
    const left = camera.left + f.left, right = camera.left + camera.width - f.right;
    const top = camera.top + f.top, bottom = camera.top + camera.height - f.bottom;
    const tray = document.querySelector(".huddle-tray")?.getBoundingClientRect();
    const covered = tray && r.left < tray.right && r.right > tray.left && r.top < tray.bottom && r.bottom > tray.top;
    // Our own follower is already beside the pointer. Panning would move it again.
    const following = el.dataset.meetingPortal === "me" && el.dataset.mode === "follow";
    if (!following && (covered || r.left < left || r.right > right || r.top < top || r.bottom > bottom)) {
      const floor = tray && tray.top - top > r.height ? Math.min(tray.top, bottom) : bottom;
      requestSnap({
        kind: "view", scale: camera.scale,
        x: camera.x + (left + right - r.left - r.right) / 2,
        y: camera.y + (top + floor - r.top - r.bottom) / 2,
      });
    }
    if (!el.disabled) el.focus({ preventScroll: true });
    el.dataset.found = "";
  };
}

function FloatingFace({ room, id, mode, face, canMove = face.self }: { room: HuddleRoom; id: string; mode: Mode; face: Face; canMove?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const movable = canMove && mode === "pin";
  const agent = face.agent ? face.name : undefined;
  const handlers = usePortalDrag(room, movable ? "pin" : null, agent);
  useLayoutEffect(() => {
    const el = ref.current!;
    const viewport = el.closest(".grid-viewport")!;
    const grips = el.querySelectorAll<HTMLElement>(".meeting-resize");
    let width = 0;
    let pointer: { x: number; y: number } | null = null;
    const draw = () => {
      const p = room.portalOf(id);
      if (!p) return;
      if (mode === "pin" && width !== (p.width ?? PORTAL_WIDTH.initial)) {
        width = p.width ?? PORTAL_WIDTH.initial;
        el.style.setProperty("--portal-width", `${width}px`);
        grips.forEach(grip => grip.setAttribute("aria-valuenow", String(width)));
      }
      let offset = "translate(-50%, -50%)";
      if (mode === "follow") {
        const f = floorInsets();
        const left = camera.x + p.x * camera.scale > camera.width - f.right - 120;
        const below = camera.y + p.y * camera.scale < f.top + 80;
        offset = `translate(${left ? "-120px" : "24px"}, ${below ? "32px" : "-100%"})`;
      }
      el.style.transform = `translate3d(${p.x}px,${p.y}px,0) scale(${1 / camera.scale}) ${offset}`;
    };
    const move = (event: Event) => {
      const e = event as PointerEvent;
      pointer = { x: e.clientX - camera.left, y: e.clientY - camera.top };
      room.setPortal({ mode: "follow", ...toWorld(pointer.x, pointer.y) });
    };
    const leave = () => { pointer = null; };
    if (face.self && mode === "follow") {
      viewport.addEventListener("pointermove", move, true);
      viewport.addEventListener("pointerleave", leave);
    }
    const offCamera = onCamera(() => {
      if (pointer) room.setPortal({ mode: "follow", ...toWorld(pointer.x, pointer.y) });
      else draw();
    });
    const offPortal = room.onPortal((key) => { if (key === id) draw(); });
    draw();
    return () => {
      offCamera();
      offPortal();
      viewport.removeEventListener("pointermove", move, true);
      viewport.removeEventListener("pointerleave", leave);
    };
  }, [room, id, mode, face.self, movable]);

  return (
    <div className="meeting-flight" ref={ref}>
      <button type="button" className="meeting-floating" data-meeting-portal={agent ? "agent" : face.self ? "me" : "peer"} data-mode={mode}
        data-room={room.huddleId} data-portal-id={id} data-agent={agent} data-tip-above="" data-touch-own disabled={!movable}
        onAnimationEnd={(e) => { if (e.animationName === "meeting-found") delete e.currentTarget.dataset.found; }}
        aria-label={movable ? agent ? `Move ${agent} on the grid` : "Move my pinned portal" : face.name}
        data-tip={movable ? "Drag or use arrows to move · + / − resize · Drop on the huddle to return" : undefined}
        {...handlers}>
        <PortalFace mode={mode} face={face} />
      </button>
      {movable && <ResizeGrips label={agent ?? "my portal"} handlers={handlers} />}
      {movable && face.self && <SelfCameraPill stream={face.stream} />}
    </div>
  );
}

/** A review uses a listen-only room. Its agents still move in the same world as joined people's cameras. */
export function AgentPortals({ room, host, canMove }: {
  room: HuddleRoom; host: React.RefObject<HTMLDivElement | null>; canMove: boolean;
}) {
  const view = useRoom(room);
  const [world, setWorld] = useState<Element | null>(null);
  useEffect(() => setWorld(host.current?.closest(".world") ?? null), [host]);
  const chars = meetingSeats(useRoster(), view.agents.map((a) => a.name));
  if (!world) return null;
  return createPortal(<div className="peer-cursors">
    {view.agents.map((a) => {
      const id = agentPortalId(a.name);
      const portal = room.portalOf(id);
      return portal && <FloatingFace key={id} room={room} id={id} mode={portal.mode} canMove={canMove}
        face={{ name: a.name, agent: { character: chars[a.name], mood: meetingMood(a, view.talking),
          voiceLevel: a.name === view.talking ? view.voiceLevel : undefined } }} />;
    })}
  </div>, world);
}

/** The normal grid only observes joins. No board/room subscriptions or camera work until then. */
export const MeetingPortals = memo(function MeetingPortals() {
  const room = useJoinedRoom();
  return room && !FLOWFORM && room.board !== "chat" ? <RoomPortals room={room} /> : null;
});

function RoomPortals({ room }: { room: HuddleRoom }) {
  const board = useActiveBoard();
  const view = useRoom(room);
  if (!board || board.boardId !== room.board || view.status !== "live" || !view.you) return null;
  const own = room.portalOf();
  return (
    <div className="peer-cursors">
      {view.peers.map((p) => {
        const portal = room.portalOf(p.id);
        return p.sending && portal && <FloatingFace key={p.id} room={room} id={p.id} mode={portal.mode}
          face={{ name: p.name, color: p.color, stream: !p.camOff && p.state === "connected" ? p.stream : null, muted: p.muted }} />;
      })}
      {own && <FloatingFace key={view.you} room={room} id={view.you} mode={own.mode}
        face={{ self: true, name: board.user.name, color: board.user.color, stream: view.camOff ? null : view.local, muted: view.muted }} />}
    </div>
  );
}
