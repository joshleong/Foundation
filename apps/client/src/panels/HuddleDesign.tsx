/**
 * Huddles on `#/design` (the ChatForm chapter): a channel's huddle card live and ended, the stage with a
 * shared screen's place, an agent's seat talking and people whose cameras are off (their portraits), the
 * controls, and the card a grid shows for a private conversation's huddle. Drawn from fixtures: no call.
 */

import type { ChatMessage } from "@foundation/protocol";
import type { RoomView } from "../lib/huddle";
import { FarLobbySpecimen, LastLobbySpecimen, LobbySpecimen, RingSpecimen } from "./MeetingLobby";
import { TogetherSpecimen } from "./Together";
import { TranscriptSpecimen } from "./HuddleView";
import { MeetingSpecimen } from "./MeetingSchedule";
import { HelperFace, MeetingAgents, VoiceChoice } from "./MeetingAgents";
import { MeetingReplay } from "./MeetingReplay";
import { CalendarSpecimen } from "../settings/CalendarConnect";
import { PortalSpecimen } from "./MeetingPortals";
import { MeetingStackSpecimen } from "./MeetingStack";
import { HuddleCard } from "../chat/HuddleCard";
import { SharedHelperPicker } from "./SharedHelperPicker";
import { CallStage } from "./HuddleCall";
import { MicGlyph, CamGlyph, ScreenGlyph } from "./callGlyphs";
import { DeviceRow, SettingsGear } from "./DeviceChip";
import { CameraPill } from "./CameraAim";
import { Standing } from "./Standing";

const dev = (deviceId: string, label: string): MediaDeviceInfo => ({ deviceId, kind: "audioinput", label, groupId: "", toJSON: () => ({}) });
import "./huddlecall.css";
import { CallTray, type CallTrayProps } from "../shell/HuddleTray";
import { CameraMover, rangeOf } from "../lib/cameraMove";

const NOW = Date.now();
const card = (over: Partial<NonNullable<ChatMessage["huddle"]>>): ChatMessage => ({
  id: `m_h${over.id}`,
  channel: "ch_shroud",
  seq: 1,
  author: { kind: "person", id: "u_ada", name: "Ada Lovelace" },
  type: "huddle",
  text: "",
  root: null,
  createdAt: NOW - 30 * 60_000,
  editedAt: null,
  deletedAt: null,
  files: [],
  reactions: [],
  replyCount: 0,
  lastReplyAt: null,
  pinned: false,
  mentions: [],
  huddle: { id: "h", startedAt: NOW - 30 * 60_000, people: [], ...over },
});

const VIEW: RoomView = {
  status: "live",
  you: "me",
  sending: false,
  local: null,
  muted: false,
  camOff: true,
  mic: { state: "on", label: "Headset Microphone" },
  cam: { state: "none", message: "No camera found." },
  peers: [
    { id: "p1", name: "Ada Lovelace", color: "var(--color-pulse)", sending: true, muted: false, camOff: true, noRec: false, stream: null, screen: null, state: "connected" },
    { id: "p2", name: "Kai Moreno", color: "var(--color-moss)", sending: true, muted: true, camOff: true, noRec: true, stream: null, screen: null, state: "connected" },
  ],
  captions: [{ id: "p1", name: "Ada Lovelace", text: "the lip is the thinnest wall left" }],
  lines: [],
  recording: { by: "Ada Lovelace" },
  recordingSelf: false,
  uploads: 0,
  speech: "off",
  transcription: "off",
  sharing: null,
  screen: null,
  noRec: false,
  agents: [{ name: "Wren", by: "Ada Lovelace", state: "talking" }],
  talking: "Wren",
  voice: true,
  captionsOn: true,
  ended: false,
};

export function HuddleDemo() {
  return (
    <div className="chat-demo-row hdemo">
      <div>
        <p className="chat-demo-cap">Together · standing on the frame: you and who is in it awake; someone to invite asleep until pointed at; sending; invited; accepted; can’t now</p>
        <TogetherSpecimen />
        <p className="chat-demo-cap">The call extends the toolbar · select Invite to see people</p>
        <TraySpecimen />
        <p className="chat-demo-cap">Before joining · point at someone to colour them in, press to invite · permissions in the bar</p>
        <LobbySpecimen />
        <p className="chat-demo-cap">A huddle held here before · the last one is a sheet under the name; a new huddle has none · the icon over the row brings everyone</p>
        <LastLobbySpecimen />
        <p className="chat-demo-cap">Many people on a tall card stand round its edges · on this Grid a hand curls into a wave, elsewhere it rests lower, offline both arms settle</p>
        <RingSpecimen />
        <p className="chat-demo-cap">The same card with the grid zoomed out to 44, 25 and 12 % · its people stay, its words rest, its name grows</p>
        <FarLobbySpecimen />
        <p className="chat-demo-cap">Live meeting · open the pill for the transcript and invitations</p>
        <MeetingStackSpecimen />
        <p className="chat-demo-cap">Shared Grid · invite a Council member or meeting helper</p>
        <div className="meeting-example"><SharedHelperPicker seats={[]} sample /></div>
        <p className="chat-demo-cap">Shared Grid · one camera on the Grid, one in the room and a helper</p>
        <div className="meeting-stack-sample"><div className="huddle-body meeting-room meeting-stack">
          <CallStage view={{ ...VIEW, captions: [], agents: [{ name: "Sage", by: "Ada", state: "listening", helper: "Sage" }] }} me="Josh" inThis listen={false}
            findPortal={(id) => id === "p1" ? () => document.querySelector(".meeting-portal-example [data-size=pin]")?.scrollIntoView({ block: "center" }) : undefined} />
        </div></div>
        <p className="chat-demo-cap">Live transcript · speakers and notes</p>
        <TranscriptSpecimen />
        <MeetingSpecimen />
        <PortalSpecimen />
        <CalendarSpecimen />
        <div className="meeting-example">
          <p className="chat-demo-cap">In a grid meeting</p>
          <div className="huddle-pop-choices"><HelperFace name="Piper" talking={false} /><HelperFace name="Sage" talking /></div>
          <VoiceChoice />
          <MeetingAgents seats={[]} />
          <p className="chat-demo-cap">Timeline · ended session</p>
          <MeetingReplay session="sample" sample />
        </div>
        <p className="chat-demo-cap">A channel's huddle · live</p>
        <HuddleCard message={card({ id: "live", startedAt: NOW - 4 * 60_000 })} live={{ id: "live", board: "chat", liveSince: NOW - 4 * 60_000, people: ["Ada Lovelace", "Kai Moreno"], recording: true, agents: ["Wren"] }} onJoin={() => {}} />
        <p className="chat-demo-cap">Ended · taken to a grid</p>
        <HuddleCard
          message={card({ id: "ended", endedAt: NOW - 4 * 60_000, people: ["Ada Lovelace", "Kai Moreno", "Noa Berg"], recorded: true, board: "b_demo", session: "hs_demo" })}
          onReplay={() => {}}
          brief={{
            lines: [
              { id: "l1", at: NOW - 20 * 60_000, speaker: "Ada Lovelace", text: "The strut needs a 2 mm fillet on the inside corner.", source: "speech" },
              { id: "l2", at: NOW - 19 * 60_000, speaker: "Wren", text: "At 2 mm the stress at the root drops by about a third.", source: "agent" },
            ],
            media: [
              { fileId: "f1", person: "Ada Lovelace", url: "" },
              { fileId: "f2", person: "Kai Moreno", url: "" },
            ],
          }}
        />
      </div>
      <div className="hdemo-stage">
        <p className="chat-demo-cap">In the call · cameras off show portraits, an agent's seat talks, captions over it</p>
        <div className="hdock" style={{ height: 340 }}>
          <div className="hdock-head">
            <span className="f-dot is-ok is-live" />
            <span className="hdock-title">Huddle · #fan-shroud</span>
            <span className="hcard-when">4:12</span>
            <span className="huddle-rec">
              <span className="huddle-rec-dot" />
              REC
            </span>
          </div>
          <div className="hdock-body">
            <CallStage view={VIEW} me="Josh" inThis={false} listen={false} />
          </div>
          <div className="huddle-controls huddle-call-controls">
            <button className="huddle-ctl" aria-label="Mute (design)">
              <MicGlyph />
            </button>
            <button className="huddle-ctl is-off" aria-label="Camera (design)">
              <CamGlyph />
            </button>
            <button className="huddle-ctl huddle-devices is-warn" aria-label="Devices (design)" data-tip="Microphone: Headset Microphone · Camera: none found">
              <SettingsGear />
              <span className="f-dot is-warn" aria-hidden />
            </button>
            <button className="huddle-ctl is-on" aria-label="Share (design)">
              <ScreenGlyph />
            </button>
            <button className="huddle-ctl is-rec" aria-label="Record (design)">
              <span className="huddle-rec-glyph" />
            </button>
            <button className="huddle-ctl huddle-ctl-text is-on" aria-label="Captions (design)">
              CC
            </button>
            <button className="huddle-ctl is-agent" aria-label="Agent (design)">
              ✦
            </button>
            <button className="f-pill huddle-stop">Stop</button>
            <span className="huddle-ctl-note" />
            <button className="f-pill">Take to a grid…</button>
            <button className="f-pill huddle-leave">Leave</button>
          </div>
        </div>
        <p className="chat-demo-cap">Device settings · connected, missing camera and blocked microphone</p>
        <div className="huddle-controls" data-design-devices>
          {(["ok", "warn", "bad"] as const).map((t) => (
            <button key={t} className={`huddle-ctl huddle-devices is-${t}`} aria-label={`Devices ${t} (design)`}>
              <SettingsGear />
              <span className={`f-dot is-${t}`} aria-hidden />
            </button>
          ))}
        </div>
        <div className="huddle-pop huddle-device-pop is-specimen f-glass" aria-label="Devices (design)">
          <DeviceRow kind="mic" state={{ state: "on", label: "Headset Microphone", deviceId: "a" }} list={[dev("a", "Headset Microphone"), dev("b", "Microphone Array (Realtek)")]} onPick={() => {}} onRetry={() => {}}>
            <span className="huddle-level">
              <span style={{ transform: "scaleX(0.45)" }} />
            </span>
          </DeviceRow>
          <DeviceRow kind="cam" state={{ state: "blocked", message: "The camera is blocked for Foundation. Allow it in the browser's site settings, then press Allow." }} list={[]} onPick={() => {}} onRetry={() => {}} />
        </div>
        <p className="chat-demo-cap">Device settings · a camera that can move</p>
        <div className="huddle-pop huddle-device-pop is-specimen f-glass" aria-label="Devices, a camera that can move (design)">
          <DeviceRow kind="cam" state={{ state: "on", label: "Insta360 Link", deviceId: "l" }} list={[dev("l", "Insta360 Link"), dev("c", "Integrated camera")]} onPick={() => {}} onRetry={() => {}}>
            <CameraPill mover={SAMPLE_LINK} />
          </DeviceRow>
        </div>
        <p className="chat-demo-cap">My own picture, pointed at, with a camera that can move · wide, in a card, small, and folded over a pulled-out video</p>
        <div className="camera-pill-examples" data-design-camera-pill>
          {[SAMPLE_LINK, SAMPLE_CAMERA, SAMPLE_CAMERA, SAMPLE_LINK].map((mover, i) => (
            <div key={i} className="huddle-tile is-self is-example">
              <Standing name="Ada Lovelace" />
              <span className="huddle-name">Ada Lovelace (you)</span>
              <CameraPill mover={mover} />
            </div>
          ))}
        </div>
        <p className="chat-demo-cap">On a grid, for someone not in the private conversation</p>
        <div className="huddle-locked" style={{ minHeight: 120 }}>
          <div className="huddle-portal">
            <div className="huddle-empty-title">Ada Lovelace's huddle</div>
            <div className="huddle-empty-note">A huddle from a private conversation. Only the people in that conversation can see who's in it, join or listen.</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** a camera that can turn and zoom, drawn from numbers: nothing is opened and nothing moves */
function sampleMover(follow: boolean | null) {
  const at: Record<string, number> = { pan: 0, tilt: 0, zoom: 100 };
  const track = {
    label: "",
    getCapabilities: () => ({ pan: { min: -522000, max: 522000, step: 3600 }, tilt: { min: -324000, max: 360000, step: 3600 }, zoom: { min: 100, max: 400, step: 1 } }),
    getSettings: () => at,
    applyConstraints: async (c: { advanced: Array<Record<string, number>> }) => void Object.assign(at, c.advanced[0]),
  } as unknown as MediaStreamTrack;
  return new CameraMover(track, rangeOf(track)!, { followOf: async () => follow, setFollow: async (_label, on) => on });
}
const SAMPLE_CAMERA = sampleMover(null);
const SAMPLE_LINK = sampleMover(true);

/** the call tray standing on a sample of the bottom bar (shell/HuddleTray.tsx; DESIGN.md "Call tray") */
function TraySpecimen() {
  const none = () => {};
  const on = { mic: none, cam: none, screen: none, sound: none, leave: none, back: none };
  const base: Omit<CallTrayProps, "name" | "status" | "inCall" | "invite"> = { face: <span>2</span>, self: "Ari", mic: true, cam: false, screen: false, sound: true, on, docked: true };
  const rows = [
    { id: "u_noa", name: "Noa Berg", kind: "person" as const, detail: "pinged 2h ago" },
    { id: "u_ivo", name: "Ivo Sato", kind: "person" as const, detail: "here now" },
    { id: "u_lea", name: "Lea Okafor", kind: "person" as const, detail: "worked here yesterday" },
    { id: "u_tom", name: "Tom Reyes", kind: "person" as const, detail: "online" },
  ];
  const states: Array<[string, CallTrayProps]> = [
    ["two in the call, one invited, one coming, one who can't now", { ...base, name: "Design huddle", status: "Ada Lovelace, Kai Moreno", inCall: [{ name: "Ada Lovelace" }, { name: "Kai Moreno" }], invite: { rows, standing: id => ({ u_ivo: "invited", u_lea: "accepted", u_tom: "declined" } as const)[id] ?? "invite", onInvite: none, onTakeBack: none } }],
    ["waiting, muted, recording, sound off", { ...base, face: <span>…</span>, mic: false, sound: false, cam: false, rec: "Recording — started by Ada Lovelace", name: "Strut review", status: "Waiting for others", inCall: [], invite: { rows: rows.slice(0, 3), standing: () => "invite", onInvite: none, onTakeBack: none } }],
    ["your second device", { ...base, name: "Design huddle", status: "Your other device", listen: { on: false, toggle: none }, inCall: [{ name: "Ada Lovelace" }], invite: null }],
    ["a camera that can move, aimed", { ...base, cam: true, name: "Design huddle", status: "Ada Lovelace", inCall: [{ name: "Ada Lovelace" }], invite: { rows, standing: () => "invite", onInvite: none, onTakeBack: none }, aim: { mover: SAMPLE_CAMERA, picture: null }, aiming: true }],
    ["an Insta360 Link in the desktop app, following", { ...base, cam: true, name: "Design huddle", status: "Ada Lovelace", inCall: [{ name: "Ada Lovelace" }], invite: { rows, standing: () => "invite", onInvite: none, onTakeBack: none }, aim: { mover: SAMPLE_LINK, picture: null }, aiming: true }],
    ["a channel's huddle, sharing the screen", { ...base, screen: true, cam: true, name: "#design", status: "Kai Moreno", inCall: [{ name: "Kai Moreno" }], invite: null }],
  ];
  return (
    <div style={{ display: "grid", gap: 12 }} data-design-call-tray>
      {states.map(([label, s]) => (
        <div key={label} className="hud-room" aria-label={`Call tray: ${label} (design)`} style={{ position: "relative", inset: "auto", height: s.aiming ? 330 : s.invite === null ? 165 : 196, pointerEvents: "auto" }}>
          <div className="hud" style={{ left: 0, right: 0 }}>
            <span />
            <div className="tool-dock">
              <div className="tool-pill f-glass">
              {["⊞"].map((g) => (
                <span key={g} className="tool-btn"><span className="tool-glyph" aria-hidden>{g}</span></span>
              ))}
              </div>
              <CallTray {...s} />
            </div>
            <span />
          </div>
        </div>
      ))}
    </div>
  );
}
