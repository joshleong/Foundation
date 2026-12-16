/**
 * The call tray (2026-12-15, Josh: "The huddle interface overlays the council interface which I don't like … the huddle
 * interface should extend the bottom tool bar instead … with the devices in the bottom portion as small pills to turn
 * on and the middle as a place with profile silhouettes of recent people to invite to the huddle"). While you're in a
 * huddle it grows up out of the tool pill (GridViewport mounts it in the bar's room, which already ends where the
 * council stands); off a grid it keeps to the corner the call chip had, head and devices only. DESIGN.md, "Call tray".
 *
 *   head     the face (the first person with video), the huddle's name, who's in it, REC, Back
 *   middle   who's in the call, then up to six people to invite, drawn as silhouettes (chat/pingLogic.ts inviteRows);
 *            a press sends that person a ChatForm ping linking the huddle's card, and only that press does
 *   foot     Mic, Camera, Screen, Sound as small pills, Leave
 *
 * The call's sound is HuddleSound's, mounted once by the shell, so it carries on wherever you go; Sound mutes it here.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { springs } from "@foundation/ui";
import { leaveHuddle, useJoinedRoom, useRoom, type HuddleRoom, type RoomView } from "../lib/huddle";
import { applySpeaker, onSpeaker } from "../lib/media";
import { getState, requestSnap } from "../state/store";
import { toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { goChat, goGrid, placeOf as placeOfHash } from "../lib/place";
import { boardName, placeOf, type ChatPlace } from "../chat/chatDrop";
import { useChat } from "../chat/model";
import { reachable, recentPings, sendPing } from "../chat/ping";
import { inviteRows, pingGroups, type PingRow } from "../chat/pingLogic";
import { othersOn, useWhereabouts } from "../lib/whereabouts";
import { CamGlyph, CamOffGlyph, MicGlyph, MicOffGlyph, Portrait, ScreenGlyph } from "../panels/HuddleCall";
import "./huddleTray.css";

// ---------------------------------------------------------------- the call's sound, here

const defaultSound = { on: true, listenHere: null as HuddleRoom | null };
let sound = defaultSound;
const soundSubs = new Set<() => void>();
function setSound(next: typeof sound) {
  sound = next;
  soundSubs.forEach((f) => f());
}
function otherDevice(view: RoomView) {
  return !!view.userId && view.peers.some(p => p.sending && p.userId === view.userId);
}
function useSound() {
  return useSyncExternalStore(
    (f) => (soundSubs.add(f), () => void soundSubs.delete(f)),
    () => sound,
  );
}

/** mounted once by the shell: the others' voices, wherever you are, unless Sound is off */
export function HuddleSound() {
  const room = useJoinedRoom();
  const view = useRoom(room);
  const { on, listenHere } = useSound();
  const another = otherDevice(view);
  useEffect(() => {
    if (!room) setSound(defaultSound);
    else if (listenHere && (room !== listenHere || !another)) setSound({ on, listenHere: null });
  }, [room, another, listenHere, on]);
  if (!room) return null;
  return <>{view.peers.map(p => p.sending && p.stream &&
    <PeerAudio key={p.id} stream={p.stream} muted={!on || (!!view.userId && p.userId === view.userId && listenHere !== room)} />
  )}</>;
}

function PeerAudio({ stream, muted }: { stream: MediaStream; muted: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    if (a.srcObject !== stream) a.srcObject = stream;
    applySpeaker(a);
    void a.play().catch(() => {});
    return onSpeaker(() => ref.current && applySpeaker(ref.current));
  }, [stream]);
  return <audio data-huddle-audio ref={ref} autoPlay muted={muted} />;
}

// ---------------------------------------------------------------- the tray, drawn

export interface TrayPerson {
  id?: string;
  name: string;
  color?: string;
}

export interface TrayInvite {
  rows: PingRow[];
  invited: Set<string>;
  onInvite(r: PingRow): void;
}

export interface CallTrayProps {
  name: string;
  status: string;
  face: ReactNode;
  rec?: string | null;
  inCall: TrayPerson[];
  /** people to invite; a note in their place when there's nobody to offer, or none for a channel's huddle */
  invite: TrayInvite | string | null;
  mic: boolean;
  cam: boolean;
  screen: boolean;
  /** someone else shares now: Screen waits */
  screenBy?: string | null;
  sound: boolean;
  listen?: { on: boolean; toggle(): void };
  on: {
    mic(): void;
    cam(): void;
    screen(): void;
    sound(): void;
    leave(): void;
    back(): void;
  };
  docked: boolean;
}

export function CallTray(p: CallTrayProps) {
  const ref = useRef<HTMLDivElement>(null);
  // the picked sections' bar rises above the tray (the bar's room knows how tall it is), and the tray is never
  // narrower than the pill it stands on, so the two read as one
  useLayoutEffect(() => {
    const el = ref.current;
    const room = el?.closest<HTMLElement>(".hud-room");
    if (!el || !room) return;
    const shell = room.closest<HTMLElement>(".shell") ?? room;
    const pill = room.querySelector<HTMLElement>("[data-tool-pill], .tool-pill");
    const ro = new ResizeObserver(() => {
      shell.style.setProperty("--huddle-tray-h", `${el.offsetHeight}px`);
      if (pill) room.style.setProperty("--huddle-pill-w", `${pill.offsetWidth}px`);
    });
    ro.observe(el);
    if (pill) ro.observe(pill);
    return () => {
      ro.disconnect();
      shell.style.removeProperty("--huddle-tray-h");
      room.style.removeProperty("--huddle-pill-w");
    };
  }, []);
  return (
    <motion.div
      ref={ref}
      className={"huddle-tray f-glass" + (p.docked ? " is-docked" : " is-floating")}
      role="region"
      aria-label={`In the huddle: ${p.name}`}
      data-huddle-tray
      initial={{ opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12, scale: 0.96 }}
      transition={{ type: "spring", ...springs.pop }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="huddle-tray-head">
        <button type="button" className="huddle-tray-face" data-tip="Back to the huddle" aria-label={"Return to " + p.name} onClick={p.on.back}>
          {p.face}
        </button>
        <div className="huddle-tray-text">
          <b>{p.name}</b>
          <span>{p.status}</span>
        </div>
        {p.listen && <button type="button" className="f-pill" aria-pressed={p.listen.on} aria-label="Hear my other device"
          data-tip={p.listen.on ? "Mute your other device here" : "Use headphones to hear your other device without echo"}
          onClick={p.listen.toggle}>{p.listen.on ? "Listening" : "Listen"}</button>}
        {p.rec && <span className="huddle-rec-dot" data-tip={p.rec} />}
        <button type="button" className="huddle-tray-back" data-tip="Back to the huddle" aria-label="Back to the huddle" onClick={p.on.back}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M6 3.5h6.5V10M12.5 3.5l-9 9" />
          </svg>
        </button>
      </div>

      {p.docked && (
        <div className="huddle-tray-people" data-huddle-tray-people>
          {p.inCall.map((who) => (
            <span key={who.id ?? who.name} className="huddle-tray-person is-in" title={who.name}>
              <Portrait name={who.name} color={who.color} size={36} />
              <span className="huddle-tray-name">{first(who.name)}</span>
            </span>
          ))}
          {p.invite !== null && <span className="huddle-tray-sep" aria-hidden />}
          {typeof p.invite === "string" ? (
            <span className="huddle-tray-note">{p.invite}</span>
          ) : (
            p.invite?.rows.map((r) => {
              const done = p.invite !== null && typeof p.invite !== "string" && p.invite.invited.has(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  className={"huddle-tray-person is-invite" + (done ? " is-invited" : "")}
                  aria-label={done ? `${r.name}: invited` : `Invite ${r.name}`}
                  data-tip={done ? `Invited: ${r.name} has a ping that links here` : `Invite ${r.name} (${r.detail})`}
                  data-huddle-invite={r.id}
                  disabled={done}
                  onClick={() => typeof p.invite !== "string" && p.invite?.onInvite(r)}
                >
                  <span className="huddle-tray-silhouette">
                    <Portrait name={r.name} size={36} />
                    <span className="huddle-tray-badge" aria-hidden>
                      {done ? "✓" : "+"}
                    </span>
                  </span>
                  <span className="huddle-tray-name">{done ? "Invited" : first(r.name)}</span>
                </button>
              );
            })
          )}
        </div>
      )}

      <div className="huddle-tray-foot" role="toolbar" aria-label="Devices">
        <Device on={p.mic} label="Mic" tip={p.mic ? "Mute" : "Unmute"} glyph={p.mic ? <MicGlyph /> : <MicOffGlyph />} onPress={p.on.mic} id="mic" />
        <Device on={p.cam} label="Camera" tip={p.cam ? "Camera off" : "Camera on"} glyph={p.cam ? <CamGlyph /> : <CamOffGlyph />} onPress={p.on.cam} id="cam" />
        <Device
          on={p.screen}
          label="Screen"
          tip={p.screen ? "Stop sharing" : p.screenBy ? `${p.screenBy} is sharing` : "Share your screen"}
          glyph={<ScreenGlyph />}
          onPress={p.on.screen}
          id="screen"
          disabled={Boolean(p.screenBy && !p.screen)}
        />
        <Device
          on={p.sound}
          label="Sound"
          tip={p.sound ? "Mute the call here" : "Hear the call"}
          glyph={p.sound ? <SoundGlyph /> : <SoundOffGlyph />}
          onPress={p.on.sound}
          id="sound"
        />
        <button type="button" className="f-pill huddle-leave" onClick={p.on.leave}>
          Leave
        </button>
      </div>
    </motion.div>
  );
}

function Device({
  on,
  label,
  tip,
  glyph,
  onPress,
  id,
  disabled,
}: {
  on: boolean;
  label: string;
  tip: string;
  glyph: ReactNode;
  onPress(): void;
  id: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={"f-pill huddle-tray-device" + (on ? " is-primary" : " is-off")}
      aria-pressed={on}
      aria-label={label}
      data-tip={tip}
      data-huddle-device={id}
      disabled={disabled}
      onClick={onPress}
    >
      {glyph}
      <span>{label}</span>
    </button>
  );
}

const first = (name: string) => name.trim().split(/\s+/)[0] || name;

const svg = {
  width: 14,
  height: 14,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};
function SoundGlyph() {
  return (
    <svg {...svg}>
      <path d="M2.5 6v4h2.5l3.5 3V3L5 6z" />
      <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4" />
    </svg>
  );
}
function SoundOffGlyph() {
  return (
    <svg {...svg}>
      <path d="M2.5 6v4h2.5l3.5 3V3L5 6z" />
      <path d="M11 6l3.5 4M14.5 6L11 10" />
    </svg>
  );
}

// ---------------------------------------------------------------- the tray, live

/**
 * The tray while you're in a huddle: `docked` in the bottom bar's room on a grid, else in the corner. The grid
 * stays mounted under ChatForm and Settings, so each one shows only where it belongs (the shell says whether the grid
 * shows: on a grid, or on Settings' own grids): one tray at a time.
 */
export function HuddleTray({ docked, gridShows }: { docked: boolean; gridShows?: boolean }) {
  const room = useJoinedRoom();
  const shown = useGridShows();
  useEffect(() => {
    if (gridShows !== undefined) setGridShows(gridShows);
  }, [gridShows]);
  return <AnimatePresence>{room && docked === shown && <LiveTray key={room.huddleId} room={room} docked={docked} />}</AnimatePresence>;
}

let gridShown = true;
const gridSubs = new Set<() => void>();
function setGridShows(on: boolean) {
  if (on === gridShown) return;
  gridShown = on;
  gridSubs.forEach((f) => f());
}
const useGridShows = () =>
  useSyncExternalStore(
    (f) => (gridSubs.add(f), () => void gridSubs.delete(f)),
    () => gridShown,
  );

function LiveTray({ room, docked }: { room: HuddleRoom; docked: boolean }) {
  const view = useRoom(room);
  const { on, listenHere } = useSound();
  const listening = listenHere === room;
  const invite = useInvite(room, view);
  const name = room.meta.name ?? getState().panels[room.huddleId]?.name ?? "Huddle";
  const others = view.peers.filter((p) => p.sending);
  const inCall = others.map(({ id, name, color }) => ({ id, name, color }));
  const names = [
    ...others.map(p => view.userId && p.userId === view.userId ? "Your other device" : p.name),
    ...view.agents.map(a => a.name),
  ];
  const lead = others.find((p) => p.stream && !p.camOff);
  const back = () => {
    const onGrid = placeOfHash(window.location.hash).kind === "grid";
    if (room.meta.channel && !(onGrid && getState().panels[room.huddleId])) return goChat("chat", room.meta.channel);
    goGrid();
    requestSnap({ kind: "object", id: room.huddleId });
  };
  const share = () => {
    if (view.screen) return room.stopShare();
    room.startShare().catch((e: Error) => e.name !== "NotAllowedError" && e.name !== "AbortError" && toast(e.message, "bad"));
  };
  return (
    <CallTray
      docked={docked}
      name={name}
      status={
        view.status === "error" || view.ended
          ? (view.error ?? "This huddle has ended")
          : view.status === "connecting" ? view.error || "Connecting…"
          : names.length ? names.join(", ") : "Waiting for others"
      }
      face={lead?.stream ? <TrayVideo stream={lead.stream} /> : <span>{others.length ? others.length : "…"}</span>}
      rec={view.recording ? (view.noRec ? "Recording — not you" : `Recording — started by ${view.recording.by}`) : null}
      inCall={inCall}
      invite={invite}
      mic={!view.muted}
      cam={!view.camOff}
      screen={Boolean(view.screen)}
      screenBy={view.sharing && !view.screen ? view.sharing.by : null}
      sound={on}
      listen={otherDevice(view) ? { on: listening, toggle: () => setSound({ on: true, listenHere: listening ? null : room }) } : undefined}
      on={{
        mic: () => room.setMuted(!view.muted),
        cam: () => room.setCamOff(!view.camOff),
        screen: share,
        sound: () => setSound({ on: !on, listenHere: null }),
        leave: leaveHuddle,
        back,
      }}
    />
  );
}

/** whom to offer: a grid's huddle only (a channel's already sees it), and only while its card is on the grid in view */
function useInvite(room: HuddleRoom, view: RoomView): TrayInvite | string | null {
  const s = useChat();
  const where = useWhereabouts();
  const [invited, setInvited] = useState<Set<string>>(() => new Set());
  const board = activeBoard()?.boardId;
  const card = getState().panels[room.huddleId];
  const place: ChatPlace | null = !room.meta.channel && card && board && board === room.board ? placeOf(card, board, boardName(board)) : null;
  const inCall = view.peers.map((p) => p.name);
  const rows = useMemo(() => {
    if (!place || !s.me) return [];
    const groups = pingGroups({
      meId: s.me.id,
      recent: recentPings(),
      card: { createdBy: card?.createdBy, assignee: card?.assignee },
      here: othersOn(where, place.board, s.me.id),
      workers: activeBoard()?.workers() ?? [],
      people: s.people.map((p) => ({ id: p.id, name: p.name })),
      agents: [],
      online: s.online,
    });
    return inviteRows(
      groups.map((g) => ({ ...g, rows: g.rows.filter(reachable) })),
      inCall,
    );
  }, [place?.board, place?.object, s.me?.id, s.people, s.online, where, inCall.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (room.meta.channel || card?.meeting?.private) return null;
  if (!place) return "Back on its grid to invite people";
  if (!s.me || s.status === "signin" || s.status === "off") return "Sign in to ChatForm to invite people";
  if (s.status === "unavailable") return "ChatForm isn't on this server yet";
  if (!rows.length) return "Nobody else to invite yet";
  return {
    rows,
    invited,
    onInvite: (r) => {
      setInvited((was) => new Set(was).add(r.id));
      sendPing(r, { ...place, label: card?.name || "a huddle" }).then(
        () => toast(`Invited ${r.name}: a ping that links this huddle`, "ok"),
        (e: Error) => {
          setInvited((was) => {
            const next = new Set(was);
            next.delete(r.id);
            return next;
          });
          toast(e.message, "bad");
        },
      );
    },
  };
}

function TrayVideo({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay muted playsInline />;
}
