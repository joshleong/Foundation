import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MeetingPortal, Mood } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { CadPreview } from "../cad/CadPreview";
import { MODEL_EXT, type Model } from "../cad/model";
import { meetingSeats, useRoster, type RosterCharacter } from "../characters/roster";
import { openContextMenu } from "../components/ContextMenu";
import { agentPortalId, type HuddleRoom, useJoinedRoom, useRoom } from "../lib/huddle";
import { useActiveBoard } from "../shell/Presence";
import { camera, onCamera, toWorld } from "../state/camera";
import { isPanel, requestSnap, useSection, type PanelMeta } from "../state/store";
import { floorInsets } from "../state/ui";
import { CallVideo, meetingMood, MicOffGlyph, Portrait } from "./HuddleCall";
import { MeetingAvatar } from "./MeetingAgents";
import "./meetingPortals.css";

type Mode = MeetingPortal["mode"];
type Face = {
  name: string; color?: string; stream?: MediaStream | null; muted?: boolean; self?: boolean;
  agent?: { character?: RosterCharacter; mood: Mood };
};

export function PortalFace({ face, mode }: { face: Face; mode: Mode }) {
  const agent = face.agent;
  return (
    <span className={`meeting-portal huddle-tile${face.self ? " is-self" : ""}${agent ? " is-agent" : ""}${agent?.mood === "talking" ? " is-talking" : ""}`} data-size={mode}>
      {agent ? <MeetingAvatar name={face.name} {...agent} /> :
        face.stream ? <CallVideo stream={face.stream} muted /> : <Portrait name={face.name} color={face.color} size={mode === "pin" ? 48 : 32} />}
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
          <Portrait name="Ada Lovelace" color="var(--color-pulse)" size={48} />
          <DragHint />
        </span>
        <PortalFace mode="pin" face={{ name: "Ada Lovelace", color: "var(--color-pulse)" }} />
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

function placementMenu(room: HuddleRoom, el: HTMLButtonElement, agent?: string) {
  const b = el.getBoundingClientRect();
  const stage = el.closest(".huddle-body")?.getBoundingClientRect() ?? b;
  const f = floorInsets();
  const right = camera.width - f.right;
  const left = stage.left - camera.left;
  const end = stage.right - camera.left;
  const x = Math.max(f.left + 88, Math.min(right - 88, right - end >= left - f.left ? end + 88 : left - 88));
  const seats = room.snapshot().agents;
  const row = agent ? seats.findIndex((s) => s.name === agent) - (seats.length - 1) / 2 : 0;
  const y = Math.max(f.top + 64, Math.min(camera.height - f.bottom - 64, stage.top - camera.top + stage.height / 2 + row * 112));
  const mode = room.portalOf(agent ? agentPortalId(agent) : undefined)?.mode;
  const focus = () => el.focus({ preventScroll: true });
  const owner = `[data-room="${CSS.escape(room.huddleId)}"]${agent ? `[data-agent="${CSS.escape(agent)}"]` : ":not([data-agent])"}`;
  const focusFace = (selector: string) => requestAnimationFrame(() =>
    document.querySelector<HTMLButtonElement>(selector + owner)?.focus({ preventScroll: true }));
  openContextMenu(b.left, b.bottom, [
    { label: "Place on grid", hint: "Drag or use the arrow keys", action: () => {
      room.setPortal({ mode: "pin", ...toWorld(x, y) }, agent);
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
  return <span className="meeting-drag-hint" aria-hidden>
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
  source?: DOMRect;
};

/** A new portal centres on the pointer. A pinned one keeps its original grab point. */
function usePortalDrag(room: HuddleRoom, from: "tile" | "pin" | null, agent?: string): React.ButtonHTMLAttributes<HTMLButtonElement> {
  const drag = useRef<PortalDrag | null>(null);
  const moved = useRef(false);
  const cancel = () => {
    const d = drag.current;
    drag.current = null;
    if (d && moved.current) room.setPortal(d.start, agent);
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
      drag.current = {
        id: e.pointerId, x: e.clientX, y: e.clientY, start,
        dx: pos ? e.clientX - camera.left - camera.x - pos.x * camera.scale : 0,
        dy: pos ? e.clientY - camera.top - camera.y - pos.y * camera.scale : 0,
        source: from === "tile" ? e.currentTarget.closest(".huddle-body")?.getBoundingClientRect() : undefined,
      };
    },
    onPointerMove(e) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (!moved.current && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      moved.current = true;
      room.setPortal({ mode: "pin", ...toWorld(e.clientX - camera.left - d.dx, e.clientY - camera.top - d.dy) }, agent);
    },
    onPointerUp(e) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const r = d.source;
      const f = floorInsets();
      const x = e.clientX - camera.left, y = e.clientY - camera.top;
      const inside = r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (inside || x < f.left || x > camera.width - f.right || y < f.top || y > camera.height - f.bottom) cancel();
      else drag.current = null;
    },
    onLostPointerCapture: cancel,
    onPointerCancel: cancel,
    onKeyDown(e) {
      if (e.key !== "Escape" || !drag.current) return;
      e.stopPropagation();
      e.preventDefault();
      cancel();
    },
    onClick(e) {
      if (!e.detail || !moved.current) placementMenu(room, e.currentTarget, agent);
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
  const ref = useRef<HTMLButtonElement>(null);
  const movable = canMove && mode === "pin";
  const agent = face.agent ? face.name : undefined;
  const handlers = usePortalDrag(room, movable ? "pin" : null, agent);
  useLayoutEffect(() => {
    const el = ref.current!;
    const viewport = el.closest(".grid-viewport")!;
    let pointer: { x: number; y: number } | null = null;
    const draw = () => {
      const p = room.portalOf(id);
      if (!p) return;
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
  }, [room, id, mode, face.self]);

  return (
    <button ref={ref} type="button" className="meeting-floating" data-meeting-portal={agent ? "agent" : face.self ? "me" : "peer"} data-mode={mode}
      data-room={room.huddleId} data-portal-id={id} data-agent={agent} data-touch-own disabled={!movable}
      onAnimationEnd={(e) => { if (e.animationName === "meeting-found") delete e.currentTarget.dataset.found; }}
      aria-label={movable ? agent ? `Move ${agent} on the grid` : "Move my pinned portal" : face.name}
      data-tip={movable ? "Drag or use the arrow keys to move · Click for options" : undefined}
      {...handlers}
      onKeyDown={(e) => {
        handlers.onKeyDown?.(e);
        const p = room.portalOf(id);
        if (!p || !movable || !e.key.startsWith("Arrow")) return;
        e.preventDefault();
        e.stopPropagation();
        const step = (e.shiftKey ? 32 : 8) / camera.scale;
        const x = p.x + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0);
        const y = p.y + (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0);
        room.setPortal({ mode, x, y }, agent);
      }}>
      <PortalFace mode={mode} face={face} />
    </button>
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
        face={{ name: a.name, agent: { character: chars[a.name], mood: meetingMood(a, view.talking) } }} />;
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
