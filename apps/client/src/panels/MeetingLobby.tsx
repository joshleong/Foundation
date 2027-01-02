import { nameStep } from "../lib/farDetail";
import { lineup, ROOM, type Lineup } from "./lineup";
import { arrange, ringFits, RING_ROOM } from "./ring";
import { APART, frameOf } from "./everyone";
import { LastHuddleSheet } from "./LastHuddle";
import type { LastHuddle } from "./heldHuddle";
import { useActiveBoard } from "../shell/Presence";
import { useSpareFaces } from "./useSpareFaces";
import { meetingSeats, useRoster, type RosterCharacter } from "../characters/roster";
import { CouncilSilhouette } from "../characters/Council";
import { GRID_PLACE, ROLES } from "@foundation/protocol";
import { useCrew } from "../lib/crewWatch";
import { useJoinedRoom, useLiveAgents } from "../lib/huddle";
import { useMeetingCouncil } from "./useMeetingCouncil";
import { agentActivity, PRESENCE, type Presence } from "./meetingActivity";
import { usePanel } from "../state/store";
import { workSection } from "./meetingCouncil";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { HuddlePeople, useInvite, type TrayInvite } from "../shell/HuddleTray";
import { STANDING, TogetherSeat, type Standing } from "./Together";
import { useRollOut } from "./useRollOut";
import { usePaperColor } from "../lib/cardPaper";
import { FLOWFORM } from "../backend/line";
import { inDesktopApp } from "../backend/native";
import { speechHint, TranscriptionControl, useWhisper } from "./MeetingTranscription";
import type { DeviceChoiceOnJoin, HuddleRoom, RoomView } from "../lib/huddle";
import { MeetingDock } from "./MeetingStack";
import { IconClose, IconDownload, IconLock, IconSearch } from "../chat/Icons";
import { DeviceChip } from "./DeviceChip";
import { MeetingGlyph } from "./MeetingGlyph";
import { canRelay } from "../lib/meetingRelay";
import { AgentGlyph } from "../shell/glyphs";
import { CamGlyph, CamOffGlyph, MicGlyph, MicOffGlyph } from "./callGlyphs";

export function DesktopDownload() {
  if (FLOWFORM || inDesktopApp()) return null;
  const { platform, maxTouchPoints } = navigator;
  if (!/^Win/.test(platform) && !(/^Mac/.test(platform) && maxTouchPoints < 2)) return null;
  return <a className="meeting-download" data-far-rest href="https://github.com/joshleong/Foundation/releases/latest" target="_blank" rel="noopener noreferrer"
    aria-label="Get the desktop app" data-tip="Get the desktop app · Windows and Apple silicon Macs · Opens in a new tab">
    <IconDownload /><span>Get the desktop app</span>
  </a>;
}

// Querying the browser's permission state never opens a device or prompts the user.
// WebKit and some desktop hosts defer the answer until a person presses Join.
function useAccess(device: "camera" | "microphone", sample: boolean) {
  const [access, set] = useState<PermissionState>();
  useEffect(() => {
    if (sample || !navigator.permissions?.query) return;
    let cancelled = false, status: PermissionStatus | undefined;
    const update = () => set(status?.state);
    void navigator.permissions.query({ name: device as PermissionName }).then(s => {
      if (cancelled) return;
      status = s;
      s.addEventListener("change", update);
      update();
    }).catch(() => {});
    return () => { cancelled = true; status?.removeEventListener("change", update); };
  }, [device, sample]);
  return sample ? "granted" : access;
}

type Place = { board: string; portal: string };
export type QuickAgent = { name: string; council?: { place: string; seatId: string } };
type Agent = QuickAgent & { detail: string; face?: RosterCharacter; active?: boolean; action?: string; home?: string };
const helpers: Agent[] = ["Sage", "Piper"].map(name => ({ name, detail: "Meeting helper" }));

/** how many people the lobby offers in all: its list scrolls, and a tall card has room to stand them */
const MOST = 40;

function Suggestions({ board, portal, start, children }: Place & { start?: (agent: QuickAgent) => void; children: (offer: Offer) => ReactNode }) {
  const invite = useInvite(board, portal, [], false, MOST);
  const active = useActiveBoard();
  const section = workSection(board, active, usePanel(portal));
  const crew = useCrew();
  const joined = useJoinedRoom();
  const shared = workSection(board, active, usePanel(joined?.huddleId));
  const live = useLiveAgents(shared && joined?.board === board ? joined : null);
  const roster = useRoster();
  const rows = useMeetingCouncil(start ? section : undefined, []);
  const council = rows.filter(r => r.status === "Ready").map(r => {
    const home = r.place === section ? "Section Council" : r.place === GRID_PLACE ? "Grid Council" : r.placeName;
    const role = ROLES[r.agent.role ?? "builder"].label;
    const activity = agentActivity(r.agent, active?.status === "live" ? crew : [], live);
    return { council: { place: r.place, seatId: r.seatId }, name: r.name, home, detail: role + " · " + home, ...activity };
  });
  const choices = start && section ? [...council, ...helpers] : [];
  const faces = meetingSeats(roster, choices.map(h => h.name));
  const agents = choices.map(h => ({ ...h, face: faces[h.name] }));
  return children({ invite: invite && typeof invite !== "string" ? invite : undefined, agents });
}

/** who could be asked in: people through ChatForm, agents by a muted start */
type Offer = { invite?: TrayInvite; agents: Agent[] };

/** the lobby's own size, before any zoom: how its people stand is decided by it */
function useLobbySize(of: RefObject<HTMLElement | null>) {
  const [size, set] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const lobby = of.current?.closest<HTMLElement>(".meeting-lobby");
    if (!lobby) return;
    const read = () => set(was => was.width === lobby.clientWidth && was.height === lobby.clientHeight ? was :
      { width: lobby.clientWidth, height: lobby.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(lobby);
    return () => ro.disconnect();
  }, [of]);
  return size;
}

/** an open sheet closes on Esc (focus back on what opened it) and on a press or focus elsewhere */
function useDismiss(open: boolean, close: () => void, group: RefObject<HTMLElement | null>, trigger: RefObject<HTMLElement | null>) {
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (!group.current?.contains(event.target as Node)) shut.current();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      shut.current();
      trigger.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("focusin", away, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("focusin", away, true);
    };
  }, [open, group, trigger]);
}

/** everyone who could be asked in, as a list: the same presses as the people standing on the card */
function InviteList({ invite, agents, start }: Offer & { start?: (agent: QuickAgent) => void }) {
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useDismiss(open, () => setOpen(false), group, trigger);
  useRollOut(open, () => setOpen(false), group);
  const people = invite?.rows ?? [];
  if (!people.length && !agents.length) return null;
  const mark = (p: Presence | undefined) => p && <i className="together-dot" data-presence={p} aria-hidden />;
  return <div className="meeting-invites" ref={group}>
    <button type="button" ref={trigger} className="meeting-act" aria-label="Invite list" data-lobby-invites
      aria-expanded={open} aria-controls={open ? id : undefined} data-tip="Everyone you can invite" onClick={() => setOpen(!open)}>
      <MeetingGlyph name="list" /><span>Invite list</span>
    </button>
    {open && <div id={id} className="meeting-invite-list wheel-own" role="group" aria-label="Invite list">
      {people.length > 0 && <ul aria-label="People">
        {people.map(r => {
          const standing = invite!.standing(r.id);
          const asks = standing === "invite" || standing === "declined";
          const presence = invite!.presence?.(r.id);
          const said = [presence && PRESENCE[presence], r.active || r.detail === "in ChatForm" ? undefined : r.detail, r.zone].filter(Boolean).join(" · ");
          return <li key={r.id}>
            {mark(presence)}
            <span className="meeting-invite-who"><b>{r.name}</b><small>{said || r.detail}</small></span>
            {asks ? <button type="button" className="f-pill" aria-label={(standing === "declined" ? "Ask again: " : "Invite ") + r.name}
              onClick={() => invite!.onInvite(r)}>{standing === "declined" ? "Ask again" : "Invite"}</button> :
              <span className={"meeting-invite-said is-" + standing}>{STANDING[standing]}</span>}
            {(standing === "invited" || standing === "accepted") && <button type="button" className="f-pill" aria-label={"Un-invite " + r.name}
              onClick={() => invite!.onTakeBack(r)}>Un-invite</button>}
          </li>;
        })}
      </ul>}
      {agents.length > 0 && <ul aria-label="Agents">
        {agents.map(({ name, council, detail }) => <li key={agentKey({ name, council })}>
          <span className="meeting-invite-agent" aria-hidden><AgentGlyph size={14} /></span>
          <span className="meeting-invite-who"><b>{name}</b><small>{detail}</small></span>
          <button type="button" className="f-pill is-agent" aria-label={"Start muted with " + name} data-tip="Joins with mic and camera off"
            onClick={() => start?.({ name, council })}>Add</button>
        </li>)}
      </ul>}
    </div>}
  </div>;
}

const agentKey = (a: QuickAgent) => JSON.stringify([a.council?.place, a.council?.seatId, a.name]);

/**
 * You, then the people and agents who could join, standing together (panels/Together.tsx); a press on one invites
 * them. Six stand at first (more on a tall card, which has them round its edges: panels/ring.ts). The icon at the end
 * of the row brings everyone, in one row that scrolls sideways, with a field to find one by name.
 */
function InviteLine({ me, invite, agents, start, local }: { me: string; invite?: TrayInvite; agents: Agent[]; start?: (agent: QuickAgent) => void; local?: boolean }) {
  const effect = local ? "Starts the local model on this computer. Your requests can add cards here." :
    "Requests can edit this Grid and use configured model credits.";
  const [expanded, expand] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const term = query.trim().toLocaleLowerCase();
  const matches = ({ name }: { name: string }) => name.toLocaleLowerCase().includes(term);
  const people = invite?.rows ?? [];
  const total = people.length + agents.length;
  // whoever stands here keeps their place while the offers behind them change
  const was = useRef<Lineup | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useLobbySize(box);
  const room = ringFits(width, height) ? RING_ROOM : ROOM;
  const stood = useRef(room);
  if (stood.current !== room) { stood.current = room; was.current = null; }
  const stands = lineup(was.current, people.map(p => p.id), agents.map(agentKey), room);
  const settled = useSettled(stands.people.length + ":" + stands.agents.length);
  useEffect(() => { if (settled) was.current = stands; });
  const standing = <T,>(all: T[], ids: string[], id: (t: T) => string) => ids.flatMap(i => all.find(t => id(t) === i) ?? []);
  const visiblePeople = term ? people.filter(matches) : expanded ? people : standing(people, stands.people, p => p.id);
  const visibleAgents = term ? agents.filter(matches) : expanded ? agents : standing(agents, stands.agents, agentKey);
  const count = visiblePeople.length + visibleAgents.length;
  const all = expanded || !!term;
  const ring = all ? { kind: "row" as const } : arrange(count + 1, width, height, RING_TOP);
  const line = useEveryone(all, count + 1);
  const spares = useSpareFaces(agents.map(a => a.name), agents.some(a => !a.face));
  const row = <HuddlePeople me={me} label="Suggested people" more={visibleAgents.length} frame={all ? line.frame : undefined} ring={ring}
    invite={invite ? { ...invite, rows: visiblePeople } : null}>
    {visibleAgents.map(({ council, name, detail, face, active, action, home }, i) =>
      <TogetherSeat agent standing="invite" name={name} key={agentKey({ name, council })} spot={ring.kind === "ring" ? ring.spots[i + 1] : undefined}
        figure={<CouncilSilhouette character={face ?? spares[name]} />}
        press={{
          label: "Start muted to invite " + name,
          tip: "Add " + name + " · " + (home || detail) + " · Join with mic and camera off" + (council ? " · " + effect : ""),
          description: [detail, action].filter(Boolean).join(" · "),
          onPress: () => start?.({ name, council }),
          data: { "data-meeting-suggestion": name, "data-active": active ? "" : undefined },
        }} />)}
  </HuddlePeople>;
  const seats = { "--seats": count + 1 } as CSSProperties;
  return <div className="meeting-suggestions" ref={box} data-settled={settled || undefined} style={seats}>
    {total > room && <div className="meeting-suggestions-foot" data-far-rest>
      {all && <div className="meeting-invite-search">
        <IconSearch />
        <input ref={search} type="text" aria-label="Find a suggestion" placeholder="Find by name"
          value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Escape" && query) { e.stopPropagation(); setQuery(""); }
          }} />
        {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); search.current?.focus(); }}><IconClose /></button>}
      </div>}
      {term && !count && <p role="status" className="meeting-no-match">No matching suggestions</p>}
      <button type="button" className="meeting-act meeting-everyone-key" aria-expanded={all} aria-label={all ? "Show fewer" : "Show all " + total}
        data-tip={all ? "Show fewer" : "Everyone you can invite · " + total} onClick={() => { setQuery(""); expand(!all); }}>
        {all ? <IconClose /> : <MeetingGlyph name="people" />}
      </button>
    </div>}
    {all ? <div ref={line.el} className="meeting-everyone wheel-own" data-everyone>{row}</div> : row}
  </div>;
}

export function MeetingLobby({ previous, council, start, place, invite, name, me, sample, privateRoom, invitation, liveOnly, capture, last }: {
  /** the huddle held here before this one, under the name */
  last?: ReactNode;
  capture?: { media: boolean; change: (on: boolean) => void };
  liveOnly?: boolean;
  start?: (agent: QuickAgent) => void;
  previous?: () => void;
  council?: () => void;
  place?: Place;
  invite?: TrayInvite;
  name: string;
  me: string;
  sample?: boolean;
  privateRoom?: boolean;
  invitation?: React.ReactNode;
}) {
  const paper = usePaperColor(true);
  const lobby = (offer: Offer) => <>
    <div className="meeting-head" data-card-paper={paper}>
      <div className="meeting-quick" data-far-rest role="group" aria-label="Huddle options">
        {council && <button type="button" className="meeting-act is-agent" onClick={council} aria-label={liveOnly ? "Start with agents" : "Set up review"}
          data-tip={liveOnly ? "Start with mic and camera off, then choose agents" : "Set up an agent review"}>
          <AgentGlyph /><span>{liveOnly ? "Start with agents" : "Set up review"}</span></button>}
        {previous && <button type="button" className="meeting-act" onClick={previous} aria-label="Previous huddles" data-tip="Previous huddles">
          <MeetingGlyph name="clock" /><span>Previous huddles</span></button>}
        {capture && <label className="meeting-act meeting-record-choice" data-tip="Record my media locally: section changes, your notes and agent replies stay on this device. Include your own camera, mic and shared screen too.">
          <input type="checkbox" aria-label="Record my media locally" checked={capture.media} onChange={e => capture.change(e.target.checked)} />
          <MeetingGlyph name="record" /><span>Record my media locally</span>
        </label>}
        {!sample && <DesktopDownload />}
        <InviteList {...offer} start={start} />
      </div>
    </div>
    <div className="meeting-lobby wheel-own" data-card-paper={paper}>
      <div className="meeting-intro">
        {/* the name holds its place at its own size; what is read is drawn over it and grows as the card is drawn smaller */}
        <strong className="meeting-title" data-name={name}><span className="huddle-grown" data-ink-kept>{name}</span></strong>
        {invitation}
        {last}
      </div>
      <InviteLine me={me} {...offer} start={start} local={liveOnly} />
    </div>
  </>;
  if (invite) return lobby({ invite, agents: [{ name: "Wren", detail: "Working on this Grid", active: true, action: "Reading the Grid" }, ...helpers] });
  return privateRoom || !place ? lobby({ agents: [] }) : <Suggestions {...place} start={start}>{lobby}</Suggestions>;
}

/** the row has been the same for a moment (or long enough was waited): it comes in once, whole, instead of one by one */
function useSettled(key: string) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (settled) return;
    const t = setTimeout(() => setSettled(true), 180);
    return () => clearTimeout(t);
  }, [key, settled]);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 900);
    return () => clearTimeout(t);
  }, []);
  return settled;
}

/**
 * The long row, as it is scrolled: which seats are in the frame, and how wide each is. A wheel over it turns the row, so
 * nobody needs a sideways one; at either end the wheel is the grid's again.
 */
function useEveryone(on: boolean, count: number) {
  const el = useRef<HTMLDivElement>(null);
  const [frame, set] = useState({ from: 0, to: 12, pitch: 0 });
  useLayoutEffect(() => {
    const box = el.current;
    if (!on || !box) return;
    const read = () => {
      const row = box.querySelector(".together");
      const pitch = row ? parseFloat(getComputedStyle(row).getPropertyValue("--stand-w")) * APART : 0;
      const next = { ...frameOf(box.scrollLeft, box.clientWidth, pitch, count), pitch };
      set((was) => was.from === next.from && was.to === next.to && was.pitch === next.pitch ? was : next);
    };
    const turn = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const by = e.deltaMode ? e.deltaY * 32 : e.deltaY, end = box.scrollWidth - box.clientWidth;
      e.preventDefault();
      if (by < 0 ? box.scrollLeft <= 0 : box.scrollLeft >= end - 1) return;
      box.scrollLeft += by;
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(box);
    box.addEventListener("scroll", read, { passive: true });
    box.addEventListener("wheel", turn, { passive: false });
    return () => {
      ro.disconnect();
      box.removeEventListener("scroll", read);
      box.removeEventListener("wheel", turn);
    };
  }, [on, count]);
  return { el, frame };
}

/** what the ring leaves clear at the top: the card's icon and actions, and the key to everyone under them */
const RING_TOP = 176;

type Setup = {
  devices: DeviceChoiceOnJoin;
  change: (v: DeviceChoiceOnJoin) => void;
  liveOnly?: boolean;
  privateRoom?: boolean;
  access?: () => void;
  sample?: boolean;
};

export function JoinControls({ devices, change, liveOnly, privateRoom, access, sample = false }: Setup) {
  const camera = useAccess("camera", sample);
  const mic = useAccess("microphone", sample);
  const permission = (state: PermissionState | undefined, enabled: boolean) =>
    !enabled ? "Off" : state === "denied" ? "Blocked" : state === "prompt" ? "Ask on join" :
      state === "granted" ? "Allowed" : "Check on join";
  const whisper = useWhisper(liveOnly, sample);
  useEffect(() => {
    if (!sample && whisper && !devices.transcription && navigator.language.toLowerCase().startsWith("en"))
      change({ ...devices, transcription: "whisper" });
  }, [whisper, devices, change, sample]);
  const mode = devices.transcription ?? (liveOnly ? "off" : "browser");
  const speech = speechHint(mode, !devices.mic, liveOnly);
  const modeName = mode === "off" ? "Off" : mode === "whisper" ? "Whisper" : "Browser";

  const visibility = privateRoom ? "Invite only" : "Grid access";
  const blocked = (devices.cam && camera === "denied") || (devices.mic && mic === "denied");
  const [open, setOpen] = useState(false);
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), group, trigger);
  useRollOut(open, () => setOpen(false), group);

  return <div className="meeting-devices" role="group" aria-label="Devices when joining">
    <div className="huddle-ctl-anchor" ref={group}>
      <button type="button" className="huddle-ctl meeting-access" aria-label={visibility}
        ref={trigger} aria-expanded={open} aria-controls={open ? panel : undefined}
        data-tip={visibility + " · Huddle permissions"} onClick={() => setOpen(!open)}>
        {privateRoom ? <IconLock size={16} /> : <MeetingGlyph name="access" />}
        <span>{visibility}</span>
      </button>
      {open && <div className="meeting-actions-sheet meeting-permissions wheel-own" role="group" aria-label="Huddle permissions" id={panel}>
        <div className="meeting-info">
          <strong>{visibility}</strong>
          <span>{privateRoom ? "Only invited people can join." : liveOnly ? "Grid members can watch. Editors can join. To share notes, save them before leaving." : "Anyone on this Grid can watch and join."}</span>
        </div>
        <div className="meeting-permission-list">
          <span>Microphone</span><b>{permission(mic, devices.mic)}</b>
          <span>Camera</span><b>{permission(camera, devices.cam)}</b>
          <span>Transcription</span><b>{modeName}</b>
        </div>
        <p>{blocked ? "Allow blocked devices in site or system settings, or turn them off to join." : "Your camera and microphone stay off until you join."} {speech}</p>
        {access && <button type="button" onClick={access}>
          <MeetingGlyph name="calendar" />{liveOnly ? "Share and schedule" : "Meeting settings"}<MeetingGlyph name="next" />
        </button>}
      </div>}
    </div>
    <button type="button" className={"huddle-ctl" + (!devices.mic || mic === "denied" ? " is-off" : "")}
      aria-label={!devices.mic ? "Mic off" : mic === "denied" ? "Mic blocked" : "Mic on"} aria-pressed={devices.mic}
      data-tip={"Microphone · " + permission(mic, devices.mic)}
      onClick={() => change({ ...devices, mic: !devices.mic })}>
      {devices.mic ? <MicGlyph /> : <MicOffGlyph />}
      {devices.mic && mic === "denied" && <span className="meeting-blocked" role="status" aria-label="Microphone blocked">!</span>}
    </button>
    <button type="button" className={"huddle-ctl" + (!devices.cam || camera === "denied" ? " is-off" : "")}
      aria-label={!devices.cam ? "Camera off" : camera === "denied" ? "Camera blocked" : "Camera on"} aria-pressed={devices.cam}
      data-tip={"Camera · " + permission(camera, devices.cam)}
      onClick={() => change({ ...devices, cam: !devices.cam })}>
      {devices.cam ? <CamGlyph /> : <CamOffGlyph />}
      {devices.cam && camera === "denied" && <span className="meeting-blocked" role="status" aria-label="Camera blocked">!</span>}
    </button>
    <TranscriptionControl mode={mode} muted={!devices.mic} whisper={whisper} liveOnly={liveOnly}
      change={transcription => change({ ...devices, transcription })} />
    <DeviceChip sample={sample} />
  </div>;
}

/** `#/design`: the lobby as it is drawn when the grid is zoomed out, the steps a zoom passes through */
export function FarLobbySpecimen() {
  return <div className="huddle-far-samples">
    {[0.44, 0.25, 0.12].map(at => <div key={at} className="huddle-far-sample" data-far-k={nameStep(at)} inert>
      <LobbySpecimen far />
    </div>)}
  </div>;
}

/** `#/design`: a card somebody met on before, with the last huddle as a sheet under its name */
export function LastLobbySpecimen() {
  return <LobbySpecimen last={{ id: "sample", at: 0, ms: 24 * 60_000, people: ["Ada Lovelace", "Kai Moreno", "Ivo Sato"], lines: 42, before: 2, said: [
    { speaker: "Kai Moreno", text: "The brazed joint held at 60 bar. I would keep the wall at 0.8 and move the port.", agent: false },
    { speaker: "Sage", text: "Moving the port by 6 mm clears the bracket. It is on the connections table.", agent: true },
    { speaker: "Ada Lovelace", text: "Good. Let’s look at the headers on Thursday.", agent: false },
  ] }} />;
}

/** `#/design`: a tall card with many people, who stand round its edges */
export function RingSpecimen() {
  return <LobbySpecimen many />;
}

const CROWD: [name: string, presence: Presence][] = [["Kai Moreno", "here"], ["Ivo Sato", "online"], ["Lea Okafor", "here"], ["Noa Berg", "offline"], ["Tom Reyes", "online"],
  ["Mira Chen", "offline"], ["Zoe Grove", "here"], ["Sol Adeyemi", "offline"], ["Jun Park", "unknown"], ["Ana Ruiz", "offline"], ["Max Weber", "online"], ["Isla Quinn", "offline"]];

export function LobbySpecimen({ far, many, last }: { far?: boolean; many?: boolean; last?: LastHuddle }) {
  const [media, setMedia] = useState(false);
  const [devices, change] = useState<DeviceChoiceOnJoin>({ mic: false, cam: true });
  const [invited, setInvited] = useState<Record<string, Standing>>({ 1: "accepted" });
  const name = "Airform design review";
  return <div className={"meeting-stack-sample " + (far ? "is-far" : many ? "is-ring-sample" : last ? "is-last-sample" : "meeting-example-lobby")}>
    <div className="huddle-body meeting-room meeting-stack">
      <MeetingLobby name={name} me="Ada Lovelace" sample capture={{ media, change: setMedia }}
        last={last && <LastHuddleSheet last={last} when="Mon 14 Dec, 10:30" long="24 min" open={() => {}} />}
        previous={() => {}} council={() => {}} liveOnly invite={{
          presence: id => CROWD[+id][1],
          rows: many || last ? CROWD.map(([name, presence], i) => ({ id: String(i), name, kind: "person", detail: "in ChatForm", active: presence === "here" || presence === "online" })) :
            ["Kai Moreno", "Ivo Sato", "Lea Okafor"].map((name, i) =>
            ({ id: String(i), name, kind: "person", detail: ["pinged 5m ago", "made this", "On this Grid"][i],
              active: i === 2, zone: i === 2 ? "UTC+2" : undefined })),
          standing: id => invited[id] ?? "invite", onInvite: r => setInvited({ ...invited, [r.id]: "invited" }), onTakeBack: r => setInvited({ ...invited, [r.id]: "invite" }),
        }} />
      <MeetingDock name={name} page="room" open={() => {}} canEdit said={0} liveOnly
        status={<span className="huddle-status"><span className="f-dot" />Quiet</span>}>
        <JoinControls devices={devices} change={change} liveOnly sample />
        <button className="f-pill is-accent" disabled>Start the huddle</button>
      </MeetingDock>
    </div>
  </div>;
}

export function MeetingConnection({ room, view }: { room: HuddleRoom; view: RoomView }) {
  const participants = view.peers.filter((p) => p.sending);
  const waiting = participants.some((p) => p.state !== "connected" && (!p.muted || !p.camOff));
  const requested = participants.some((p) => p.relay);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, [waiting]);
  if (view.status !== "live") return <div className="meeting-connection" data-far-rest role="status">{view.error ?? "Connecting to the room…"}</div>;
  if (!slow && !view.relay && !requested && !view.relayError) return null;
  if (room.meta.liveOnly) return <div className="meeting-connection" data-far-rest role="status">Connecting directly to other devices. If video stalls, try a different network.</div>;
  const supported = canRelay();
  const message = view.relay ? (participants.some((p) => p.relayed) ? "Camera and mic via Foundation · Screen sharing stays direct" : requested ? "Relay on · Waiting for media" : "Waiting for others to enable the relay.")
    : !supported ? "Relay unavailable in this browser. Trying a direct connection."
    : "Route camera and mic through Foundation with others who opt in.";
  return (
    <div className="meeting-connection" data-far-rest role="status">
      <span>{view.relayError || message}</span>
      {supported && <button className="f-pill" onClick={() => room.setRelay(!view.relay)}>{view.relay ? "Use direct" : "Use relay"}</button>}
    </div>
  );
}
