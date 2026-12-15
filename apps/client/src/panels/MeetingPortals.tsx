import { memo, useLayoutEffect, useRef } from "react";
import type { MeetingPortal } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { openContextMenu } from "../components/ContextMenu";
import { type HuddleRoom, useJoinedRoom, useRoom } from "../lib/huddle";
import { useActiveBoard } from "../shell/Presence";
import { camera, onCamera, toWorld } from "../state/camera";
import { floorInsets } from "../state/ui";
import { CallVideo, MicOffGlyph, Portrait } from "./HuddleCall";
import "./meetingPortals.css";

type Mode = MeetingPortal["mode"];
type Face = { name: string; color?: string; stream?: MediaStream | null; muted?: boolean; self?: boolean };

export function PortalFace({ face, mode }: { face: Face; mode: Mode }) {
  return (
    <span className={`meeting-portal huddle-tile${face.self ? " is-self" : ""}`} data-size={mode}>
      {face.stream ? <CallVideo stream={face.stream} muted /> : <Portrait name={face.name} color={face.color} size={mode === "pin" ? 48 : 32} />}
      <span className="meeting-portal-name">
        {face.muted && <MicOffGlyph />}
        <span>{face.name}</span>
      </span>
    </span>
  );
}

export function PortalSpecimen() {
  return (
    <>
      <p className="chat-demo-cap">On the grid · pinned and following a cursor</p>
      <div className="meeting-portal-example">
        <span className="meeting-tile-example huddle-tile">
          <Portrait name="Ada Lovelace" color="var(--color-pulse)" size={48} />
          <DragHint />
        </span>
        <PortalFace mode="pin" face={{ name: "Ada Lovelace", color: "var(--color-pulse)" }} />
        <PortalFace mode="follow" face={{ name: "Kai Moreno", muted: true, color: "var(--color-moss)" }} />
      </div>
    </>
  );
}

function placementMenu(room: HuddleRoom, el: HTMLButtonElement) {
  const b = el.getBoundingClientRect();
  const stage = el.closest(".huddle-body")?.getBoundingClientRect() ?? b;
  const f = floorInsets();
  const right = camera.width - f.right;
  const left = stage.left - camera.left;
  const end = stage.right - camera.left;
  const x = Math.max(f.left + 88, Math.min(right - 88, right - end >= left - f.left ? end + 88 : left - 88));
  const y = Math.max(f.top + 64, Math.min(camera.height - f.bottom - 64, stage.top - camera.top + stage.height / 2));
  const mode = room.portalOf()?.mode;
  const focus = () => el.focus({ preventScroll: true });
  openContextMenu(b.left, b.bottom, [
    { label: "Place on grid", hint: "Drag your face or use the arrow keys", action: () => {
      room.setPortal({ mode: "pin", ...toWorld(x, y) });
      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[data-meeting-portal="me"]')?.focus({ preventScroll: true }));
    } },
    { label: "Follow my cursor", disabled: mode === "follow", action: () => {
      room.setPortal({ mode: "follow", ...toWorld(b.left - camera.left, b.top - camera.top) });
      focus();
    } },
    { label: "Return to room", disabled: !mode, action: () => { room.setPortal(null); focus(); } },
  ], { kind: "My portal", el, onDismiss: focus });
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
    Drag to grid
  </span>;
}

/** Drag anywhere on your own video. A click, Enter or Space opens the same choices as the toolbar. */
export function PortalHandle({ room }: { room: HuddleRoom }) {
  const view = useRoom(room);
  const handlers = usePortalDrag(room, "tile");
  return <button type="button" className="meeting-drag-handle" data-touch-own disabled={view.status !== "live"}
    aria-label="Drag my video to the grid" aria-haspopup="menu" {...handlers}>
    <DragHint />
  </button>;
}

type PortalDrag = {
  id: number; x: number; y: number; dx: number; dy: number;
  start: MeetingPortal | null;
  source?: DOMRect;
};

/** A new portal centres on the pointer. A pinned one keeps its original grab point. */
function usePortalDrag(room: HuddleRoom, from: "tile" | "pin" | null): React.ButtonHTMLAttributes<HTMLButtonElement> {
  const drag = useRef<PortalDrag | null>(null);
  const moved = useRef(false);
  const cancel = () => {
    const d = drag.current;
    drag.current = null;
    if (d && moved.current) room.setPortal(d.start);
  };
  if (!from) return {};
  return {
    onPointerDown(e) {
      if (e.button !== 0 || !e.isPrimary || drag.current) return;
      const start = room.portalOf() ?? null;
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
      room.setPortal({ mode: "pin", ...toWorld(e.clientX - camera.left - d.dx, e.clientY - camera.top - d.dy) });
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
      if (!e.detail || !moved.current) placementMenu(room, e.currentTarget);
    },
  };
}

function FloatingFace({ room, id, mode, face }: { room: HuddleRoom; id: string; mode: Mode; face: Face }) {
  const ref = useRef<HTMLButtonElement>(null);
  const movable = face.self && mode === "pin";
  const handlers = usePortalDrag(room, movable ? "pin" : null);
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
    <button ref={ref} type="button" className="meeting-floating" data-meeting-portal={face.self ? "me" : "peer"} data-mode={mode}
      data-touch-own disabled={!movable} aria-label={movable ? "Move my pinned portal" : face.name}
      data-tip={movable ? "Drag or use the arrow keys to move · Click for options" : undefined}
      {...handlers}
      onKeyDown={(e) => {
        handlers.onKeyDown?.(e);
        const p = room.portalOf();
        if (!p || !movable || !e.key.startsWith("Arrow")) return;
        e.preventDefault();
        e.stopPropagation();
        const step = (e.shiftKey ? 32 : 8) / camera.scale;
        const x = p.x + (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0);
        const y = p.y + (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0);
        room.setPortal({ mode, x, y });
      }}>
      <PortalFace mode={mode} face={face} />
    </button>
  );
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
