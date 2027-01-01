/** The live call extends the tool pill. Off a Grid, the tray follows the call.
 * Sound belongs to the shell and each moved video has just one playback surface.
 * A camera that can move is aimed from the button beside Camera (panels/CameraAim.tsx).
 */

import { Children, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { durations, easings, springs } from "@foundation/ui";
import type { ReachTold } from "@foundation/protocol";
import { Together, TogetherSeat, type Standing } from "../panels/Together";
import type { Arrangement } from "../panels/ring";
import { rememberInvite, takeBack, useInvites } from "../panels/invites";
import { askIn, useReach } from "../chat/reach";
import { InviteByMail } from "./InviteByMail";
import { standingOf } from "../panels/inviteLogic";
import { togetherLooks } from "../panels/togetherLooks";
import { leaveHuddle, useJoinedRoom, useRoom, type HuddleRoom, type RoomView } from "../lib/huddle";
import { applySpeaker, onSpeaker } from "../lib/media";
import { getState, requestSnap } from "../state/store";
import { toast } from "../state/ui";
import { useActiveBoard } from "./Presence";
import { useGridOffsets } from "../lib/gridOffset";
import { inviteActivity, presenceOf, PRESENCE, type InviteRow, type Presence } from "../panels/meetingActivity";
import { goChat, goGrid, placeOf as placeOfHash } from "../lib/place";
import { boardName, placeOf, type ChatPlace } from "../chat/chatDrop";
import { useChat } from "../chat/model";
import { reachable, recentPings, sendPing } from "../chat/ping";
import { inviteRows, pingGroups, type PingRow } from "../chat/pingLogic";
import { othersOn, useWhereabouts } from "../lib/whereabouts";
import { CameraAim, AimGlyph, type Aim } from "../panels/CameraAim";
import { moverOf } from "../lib/cameraMove";
import { CallVideo, Portrait } from "../panels/HuddleCall";
import { LeaveGlyph, CamGlyph, CamOffGlyph, MicGlyph, MicOffGlyph, ScreenGlyph } from "../panels/callGlyphs";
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
  agent?: boolean;
}

export interface TrayInvite {
  rows: InviteRow[];
  /** where each of them stands: to invite, on its way, invited, and what they answered */
  standing(id: string): Standing;
  /** how their invitation reached them, once the server says */
  told?(id: string): ReachTold["state"] | undefined;
  /** whether they are on this grid, online or away, from what this person may already see */
  presence?(id: string): Presence;
  onInvite(r: PingRow): void;
  /** someone I invited, pressed again: the invitation is taken back */
  onTakeBack(r: PingRow): void;
  /** someone who has never opened Foundation, by their address: only where this server can send email */
  onMail?(email: string, once: string): Promise<unknown>;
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
  /** my camera, while it is on and can move */
  aim?: Aim | null;
  /** opened on aiming (the design page) */
  aiming?: boolean;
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
  const [panel, show] = useState<"people" | "aim" | null>(p.aiming ? "aim" : null);
  const expanded = panel === "people";
  const aiming = panel === "aim" && Boolean(p.aim);
  const back = useRef<HTMLButtonElement | null>(null);
  const toggle = (which: "people" | "aim") => (e: React.MouseEvent<HTMLButtonElement>) => {
    back.current = e.currentTarget;
    show(panel === which ? null : which);
  };
  useEffect(() => {
    // aiming stays open while you look at the grid: only the people close on a press elsewhere
    if (!expanded) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) show(null); };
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
        if (!(expanded || aiming) || e.key !== "Escape") return;
        e.stopPropagation();
        show(null);
        back.current?.focus();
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
          {p.invite && typeof p.invite !== "string" && p.invite.onMail && <InviteByMail onAsk={p.invite.onMail} />}
          <HuddlePeople me={p.self} inCall={p.inCall.filter(who => !who.agent)} invite={p.invite} label="People in the huddle and to invite" size="min(72px, calc(100cqw / (var(--fig-n) * 0.74 + 0.52)))" />
        </div>
      )}
      </div>}

      {aiming && present && <div className={p.docked ? "f-glass huddle-tray-list is-aim" : "huddle-tray-aiming"}>
        <CameraAim aim={p.aim!} />
      </div>}

      <div className="huddle-tray-foot" role="toolbar" aria-label="Devices">
        <div className="huddle-tray-devices">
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
            onClick={toggle("people")}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" aria-hidden>
              <circle cx="6" cy="5" r="2.6"/><path d="M1.5 13c0-4.8 9-4.8 9 0M11 6h4m-2-2v4"/>
            </svg>
            <span>Invite</span>
          </button>
        </>}
        <Device on={p.mic} label="Mic" tip={p.mic ? "Mute" : "Unmute"} glyph={p.mic ? <MicGlyph /> : <MicOffGlyph />} onPress={p.on.mic} id="mic" />
        <Device on={p.cam} label="Camera" tip={p.cam ? "Camera off" : "Camera on"} glyph={p.cam ? <CamGlyph /> : <CamOffGlyph />} onPress={p.on.cam} id="cam" />
        {p.aim && <button type="button" className="f-pill huddle-tray-device huddle-tray-aim" aria-label="Aim the camera" aria-expanded={aiming}
          data-tip={aiming ? "Done aiming" : "Aim the camera: turn it, tilt it, zoom"} data-huddle-aim onClick={toggle("aim")}>
          <AimGlyph />
        </button>}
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
        </div>
        <button type="button" className="f-pill huddle-leave" onClick={p.on.leave} aria-label="Leave" data-tip="Leave huddle">
          <LeaveGlyph />
        </button>
      </div>
    </motion.div>
  );
}

/**
 * Who stands at a huddle: you, whoever is in it, then the people you could invite, in one row (panels/Together.tsx).
 * Someone to invite is not coloured in until they are pointed at; the press invites them, and nothing else does. The next
 * press takes it back.
 */
export function HuddlePeople({ me, inCall = [], invite, label, size, more = 0, frame, ring, children }: {
  me?: string;
  inCall?: TrayPerson[];
  invite: CallTrayProps["invite"];
  label: string;
  size?: string;
  /** how many more seats the children add (an agent each) */
  more?: number;
  /** only these seats of a long row are drawn, and the rest are room `pitch` px wide each (panels/everyone.ts) */
  frame?: { from: number; to: number; pitch: number };
  /** the places round a tall card's edges: you, then the added seats, then the people take them in that order */
  ring?: Arrangement;
  children?: ReactNode;
}) {
  const rows = invite && typeof invite !== "string" ? invite.rows : [];
  const looks = togetherLooks([...(me ? [me] : []), ...inCall.map(p => p.name), ...rows.map(r => r.name)]);
  let at = 0;
  const spots = ring?.kind === "ring" ? ring.spots : undefined;
  const spot = (person: number) => spots?.[person < (me ? 1 : 0) ? 0 : person + more];
  const shown = (seats: ReactNode) => {
    if (!frame) return seats;
    const all = Children.toArray(seats);
    const room = (n: number) => { const style = { width: n * frame.pitch }; return <i aria-hidden style={style} />; };
    return <>{room(frame.from)}{all.slice(frame.from, frame.to)}{room(Math.max(0, all.length - frame.to))}</>;
  };
  return <>
    {typeof invite === "string" && <span className="huddle-tray-note">{invite}</span>}
    <Together label={label} size={size} count={looks.length + more} line={!!frame} ring={ring}>{shown([
      me && <TogetherSeat key="me" name={me} label="You" spot={spot(0)} look={looks[at++]} on />,
      inCall.map(who => <TogetherSeat key={who.id ?? who.name} name={who.name} spot={spot(at)} look={looks[at++]} on standing="here" />),
      invite && typeof invite !== "string" && rows.map(r => {
        const standing = invite.standing(r.id);
        // someone who can't now may be asked again; a press on someone already asked takes it back
        const open = standing === "invite" || standing === "declined";
        const back = standing === "invited" || standing === "accepted";
        const told = standing === "invited" ? invite.told?.(r.id) : undefined;
        const detail = r.detail.replace(/^worked here /, "Here ") + (r.zone ? " · " + r.zone : "");
        const presence = invite.presence?.(r.id);
        const whereabouts = presence && (presence === "offline" || presence === "unknown") ? " · " + PRESENCE[presence] : "";
        return <TogetherSeat key={r.id} name={r.name} spot={spot(at)} presence={presence} look={looks[at++]} on={!open} standing={standing} word={told && told !== "waiting" && told !== "none" ? TOLD[told] : undefined}
          press={{
            label: SAID[standing](r.name),
            tip: (standing === "invited" ? "Invited: " + r.name + " " + (told ? TOLD_TIP[told] : "has a ping that links here, and hasn't answered yet")
              : standing === "accepted" ? r.name + " said they're coming"
              : standing === "sending" ? "Inviting " + r.name
              : (standing === "declined" ? r.name + " can't now · Ask again" : "Invite " + r.name) + " via ChatForm" + (r.detail === "in ChatForm" ? "" : " · " + detail) + whereabouts)
              + (back ? " · Press to un-invite" + (told === "mail" ? " (the email stays sent)" : "") : ""),
            description: detail + whereabouts + (back ? " · Press to un-invite" : ""),
            disabled: !open && !back,
            back,
            busy: standing === "sending",
            onPress: () => (back ? invite.onTakeBack(r) : invite.onInvite(r)),
            data: { "data-huddle-invite": r.id, "data-active": r.active ? "" : undefined },
          }} />;
      }),
      children,
    ])}</Together>
  </>;
}

type Told = ReachTold["state"];
const TOLD: Record<Told, string> = { seen: "Seen", window: "In ChatForm", device: "Told", mail: "Emailed", waiting: "Invited", none: "Invited" };
const TOLD_TIP: Record<Told, string> = {
  seen: "has seen it, and hasn't answered yet",
  window: "has it in ChatForm, open now",
  device: "was told on a device of theirs",
  mail: "was sent an email that opens this huddle",
  waiting: "is being told now",
  none: "isn't here now. It waits in ChatForm: they have no device or email that can be told",
};

const SAID: Record<Standing, (name: string) => string> = {
  invite: n => "Invite " + n,
  sending: n => "Inviting " + n,
  invited: n => n + ": invited",
  accepted: n => n + ": accepted",
  declined: n => n + " can't now: ask again",
  here: n => n + " is here",
};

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
  const inCall = [...others.map(({ id, name, color }) => ({ id, name, color })), ...view.agents.map(a => ({ name: a.name, agent: true }))];
  const names = [
    ...others.map(p => view.userId && p.userId === view.userId ? "Your other device" : p.name),
    ...view.agents.map(a => a.name),
  ];
  const mover = view.camOff ? null : moverOf(view.local?.getVideoTracks()[0]);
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
      aim={mover && view.local ? { mover, picture: view.local } : null}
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
export function useInvite(grid: string, portal: string, inCall: string[], channel = false, most?: number): TrayInvite | string | null {
  const s = useChat();
  const where = useWhereabouts();
  const invites = useInvites(grid, portal, s.me?.id);
  const mails = useReach().view?.mail.state === "ready";
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  /** when each of my invitations went out from here: the second half of a double press doesn't take it back */
  const landed = useRef(new Map<string, number>());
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
      most,
    ).map(row => inviteActivity(row, online, here.people, offsets));
  }, [active, place?.board, place?.object, s.me?.id, s.status, s.people, s.online, where, offsets, inCall.join("|"), most]); // eslint-disable-line react-hooks/exhaustive-deps
  if (channel || card?.meeting?.private) return null;
  if (!place) return "Back on its grid to invite people";
  if (!s.me || s.status === "signin" || s.status === "off") return "Sign in to ChatForm to invite people";
  if (s.status === "unavailable") return "ChatForm isn't on this server yet";
  if (!rows.length && !mails) return "Nobody else to invite yet";
  return {
    rows,
    standing: (id) => standingOf(invites(id), pending.has(id)),
    told: (id) => invites(id)?.told,
    // the same two lists the rows are made of: nothing more is asked about anyone
    presence: (id) => presenceOf(id, s.status === "live" ? s.online : null, offsets ? othersOn(where, place.board, s.me!.id).people : []),
    onMail: mails ? (email, once) => askIn({ email, board: grid, object: portal, once }) : undefined,
    onInvite: (r) => {
      const now = standingOf(invites(r.id), pending.has(r.id));
      if (now !== "invite" && now !== "declined") return;
      setPending((was) => new Set(was).add(r.id));
      sendPing(r, { ...place, label: card?.name || "a huddle" }).then(
        (message) => {
          rememberInvite(grid, portal, r, message);
          landed.current.set(r.id, performance.now());
          toast("Invited " + r.name + " through ChatForm", "ok");
        },
        (e: Error) => toast(e.message, "bad"),
      ).finally(() => setPending(was => {
        const next = new Set(was);
        next.delete(r.id);
        return next;
      }));
    },
    onTakeBack: (r) => {
      if (performance.now() - (landed.current.get(r.id) ?? -Infinity) < DOUBLE_MS) return;
      takeBack(grid, portal, r.id).then(() => toast(r.name + " is no longer invited", "ok"), (e: Error) => toast(e.message, "bad"));
    },
  };
}
const DOUBLE_MS = 700;
