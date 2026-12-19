/** The live call extends the tool pill. Off a Grid, the tray follows the call.
 * Sound belongs to the shell and each moved video has just one playback surface.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { durations, easings, springs } from "@foundation/ui";
import { IconPlus } from "../chat/Icons";
import { MeetingGlyph } from "../panels/MeetingGlyph";
import { leaveHuddle, useJoinedRoom, useRoom, type HuddleRoom, type RoomView } from "../lib/huddle";
import { applySpeaker, onSpeaker } from "../lib/media";
import { getState, requestSnap } from "../state/store";
import { toast } from "../state/ui";
import { useActiveBoard } from "./Presence";
import { useGridOffsets } from "../lib/gridOffset";
import { inviteActivity, type InviteRow } from "../panels/meetingActivity";
import { goChat, goGrid, placeOf as placeOfHash } from "../lib/place";
import { boardName, placeOf, type ChatPlace } from "../chat/chatDrop";
import { useChat } from "../chat/model";
import { reachable, recentPings, sendPing } from "../chat/ping";
import { inviteRows, pingGroups, type PingRow } from "../chat/pingLogic";
import { othersOn, useWhereabouts } from "../lib/whereabouts";
import { CallVideo, LeaveGlyph, CamGlyph, CamOffGlyph, MicGlyph, MicOffGlyph, Portrait, ScreenGlyph } from "../panels/HuddleCall";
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
    room?.setQuiet(!on);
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
  rows: InviteRow[];
  invited: Set<string>;
  pending?: Set<string>;
  onInvite(r: PingRow): void;
}

export interface CallTrayProps {
  name: string;
  status: string;
  face: ReactNode;
  self?: string;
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
  const present = useIsPresent();
  const reduce = useReducedMotion();
  const closed = p.docked ? { width: 0 } : { opacity: 0, y: 12, scale: 0.96 };
  const [expanded, expand] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) expand(false); };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("focusin", close, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("focusin", close, true);
    };
  }, [expanded]);
  const faces = p.self ? [{ name: p.self, id: "self" }, ...p.inCall] : p.inCall;
  return (
    <motion.div
      ref={ref}
      className={"huddle-tray" + (p.docked ? " is-docked" : " f-glass is-floating")}
      role="region"
      aria-label={"In the huddle: " + p.name}
      onKeyDown={e => {
        if (!expanded || e.key !== "Escape") return;
        e.stopPropagation();
        expand(false);
        ref.current?.querySelector<HTMLButtonElement>(".huddle-tray-toggle")?.focus();
      }}
      data-huddle-tray
      inert={!present}
      initial={reduce ? false : closed}
      animate={p.docked ? { width: "auto" } : { opacity: 1, y: 0, scale: 1 }}
      exit={closed}
      transition={reduce ? { duration: 0 } : p.docked
        ? { duration: durations.pane / 1000, ease: easings.move }
        : { type: "spring", ...springs.pop }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {(!p.docked || (expanded && present)) && <div className={p.docked ? "f-glass huddle-tray-list" : "huddle-tray-summary"}>
      <div className="huddle-tray-head">
        <button type="button" className="huddle-tray-face" data-tip="Back to the huddle" aria-label={"Return to " + p.name} onClick={p.on.back}>
          {p.docked ? <span>{p.inCall.length + 1}</span> : p.face}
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
          <InviteButtons invite={p.invite} />
        </div>
      )}
      </div>}

      <div className="huddle-tray-foot" role="toolbar" aria-label="Devices">
        {p.docked && <>
          <button type="button" className="huddle-faces" data-tip={p.name + " · " + p.status + " · Return to huddle"}
            aria-label={"Go to " + p.name} onClick={p.on.back}>
            {faces.slice(0, 4).map((who, i) =>
              <span key={who.id ?? i}><Portrait name={who.name} color={who.color} size={28} /></span>)}
            {faces.length > 4 && <span className="huddle-rest">+{faces.length - 4}</span>}
            {p.rec && <span className="huddle-rec-dot" data-tip={p.rec} />}
          </button>
          <button type="button" className="f-pill huddle-tray-toggle" aria-label="Invite people"
            aria-expanded={expanded} data-tip={expanded ? "Hide people" : p.name + " · " + p.status + " · People and invitations"}
            onClick={() => expand(!expanded)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" aria-hidden>
              <circle cx="6" cy="5" r="2.6"/><path d="M1.5 13c0-4.8 9-4.8 9 0M11 6h4m-2-2v4"/>
            </svg>
            <span>Invite</span>
          </button>
        </>}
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
        <button type="button" className="f-pill huddle-leave" onClick={p.on.leave} aria-label="Leave" data-tip="Leave huddle">
          <LeaveGlyph />
        </button>
      </div>
    </motion.div>
  );
}

export function InviteLabel({ name, pending, done }: { name: string; pending?: boolean; done?: boolean }) {
  return <span className="meeting-invite-label">
    <span className="meeting-seat-name">{name}</span>
    <span className="meeting-invite-mark" aria-hidden>
      {pending ? "…" : done ? <MeetingGlyph name="check" /> : <IconPlus />}
    </span>
  </span>;
}

export function InviteButtons({ invite, seats = false }: { invite: CallTrayProps["invite"]; seats?: boolean }) {
  return <>
    {typeof invite === "string" ? (
      <span className="huddle-tray-note">{invite}</span>
    ) : (
      invite?.rows.map((r) => {
        const done = invite.invited.has(r.id);
        const pending = invite.pending?.has(r.id);
        const detail = r.detail.replace(/^worked here /, "Here ") + (r.zone ? " · " + r.zone : "");
        return (
          <button
            key={r.id}
            type="button"
            className={(seats ? "meeting-seat" : "huddle-tray-person is-invite") + (done ? " is-invited" : "")}
            aria-label={done ? `${r.name}: invited` : pending ? `Inviting ${r.name}` : `Invite ${r.name}`}
            aria-busy={pending}
            data-tip={done ? `Invited: ${r.name} has a ping that links here` : `Invite ${r.name} via ChatForm${r.detail === "in ChatForm" ? "" : " · " + detail}`}
            data-active={seats && r.active || undefined}
            aria-description={seats ? detail : undefined}
            data-huddle-invite={r.id}
            disabled={done || pending}
            onClick={() => invite.onInvite(r)}
          >
            {seats ? <>
              <span className="meeting-seat-detail" title={r.zone ? "Shared UTC offset" : undefined}>{pending ? "Sending…" : done ? "Invited" : detail}</span>
              <InviteLabel name={r.name} pending={pending} done={done} />
              <span className="meeting-seat-image">
                <span className="meeting-figure"><Portrait name={r.name} size="suggestion" /></span>
              </span>
            </> : <>
              <span className="huddle-tray-silhouette">
                <Portrait name={r.name} size={36} />
                <span className="huddle-tray-badge" aria-hidden>
                  {pending ? "…" : done ? <MeetingGlyph name="check" /> : <IconPlus />}
                </span>
              </span>
              <span className="huddle-tray-name">{pending ? "Sending…" : done ? "Invited" : first(r.name)}</span>
            </>}
          </button>
        );
      })
    )}
  </>;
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
  const invite = useInvite(room.board, room.huddleId, view.peers.filter(p => p.sending).map(p => p.name), !!room.meta.channel);
  const name = room.meta.name ?? getState().panels[room.huddleId]?.name ?? "Huddle";
  const others = view.peers.filter((p) => p.sending);
  const inCall = [...others.map(({ id, name, color }) => ({ id, name, color })), ...view.agents.map(a => ({ name: a.name }))];
  const names = [
    ...others.map(p => view.userId && p.userId === view.userId ? "Your other device" : p.name),
    ...view.agents.map(a => a.name),
  ];
  const lead = others.find((p) => p.stream && !p.camOff && !room.portalOf(p.id));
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
      self={room.localName}
      name={name}
      status={
        view.status === "error" || view.ended
          ? (view.error ?? "This huddle has ended")
          : view.status === "connecting" ? view.error || "Connecting…"
          : names.length ? names.join(", ") : "Waiting for others"
      }
      face={!docked && lead?.stream ? <CallVideo stream={lead.stream} muted /> : <span>{inCall.length ? inCall.length + 1 : "…"}</span>}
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
        sound: () => { room.setQuiet(on); setSound({ on: !on, listenHere: null }); },
        leave: leaveHuddle,
        back,
      }}
    />
  );
}

/** whom to offer: a grid's huddle only (a channel's already sees it), and only while its card is on the grid in view */
export function useInvite(grid: string, portal: string, inCall: string[], channel = false): TrayInvite | string | null {
  const s = useChat();
  const where = useWhereabouts();
  const [invited, setInvited] = useState<Set<string>>(() => new Set());
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const active = useActiveBoard();
  const board = active?.boardId;
  const card = getState().panels[portal];
  const place: ChatPlace | null = !channel && card && board && board === grid ? placeOf(card, board, boardName(board)) : null;
  const offsets = useGridOffsets(place && !card.meeting?.private && s.status === "live" &&
    !s.remote && active?.user.id === s.me?.id ? active : null);
  const rows = useMemo(() => {
    if (!place || !s.me) return [];
    const online = s.status === "live" ? s.online : [];
    const here = othersOn(where, place.board, s.me.id);
    const groups = pingGroups({
      meId: s.me.id,
      recent: recentPings(),
      card: { createdBy: card?.createdBy, assignee: card?.assignee },
      here: { people: offsets ? here.people.filter(p => online.includes(p.id)) : [], agents: [] },
      workers: active?.workers() ?? [],
      people: s.people.map((p) => ({ id: p.id, name: p.name })),
      agents: [],
      online,
    });
    return inviteRows(
      groups.map((g) => ({ ...g, rows: g.rows.filter(reachable) })),
      inCall,
    ).map(row => inviteActivity(row, online, here.people, offsets));
  }, [active, place?.board, place?.object, s.me?.id, s.status, s.people, s.online, where, offsets, inCall.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (channel || card?.meeting?.private) return null;
  if (!place) return "Back on its grid to invite people";
  if (!s.me || s.status === "signin" || s.status === "off") return "Sign in to ChatForm to invite people";
  if (s.status === "unavailable") return "ChatForm isn't on this server yet";
  if (!rows.length) return "Nobody else to invite yet";
  return {
    rows,
    invited, pending,
    onInvite: (r) => {
      if (invited.has(r.id) || pending.has(r.id)) return;
      setPending((was) => new Set(was).add(r.id));
      sendPing(r, { ...place, label: card?.name || "a huddle" }).then(
        () => {
          setInvited((was) => new Set(was).add(r.id));
          toast("Invited " + r.name + " through ChatForm", "ok");
        },
        (e: Error) => toast(e.message, "bad"),
      ).finally(() => setPending(was => {
        const next = new Set(was);
        next.delete(r.id);
        return next;
      }));
    },
  };
}
