/**
 * The huddle portal — a video call that lives at a place on the board.
 *
 * Room: the faces of everyone in it, live captions under them, and the call's
 * controls. Anyone with the portal on screen sees who's there (receive-only,
 * sound off until they listen in); Join sends your camera and mic. Notes: the
 * live transcript, speaker by speaker, with a field for typed lines (Granola's
 * notes beside the call). Archive: every past session — who came, what was
 * said, the recordings — with "✦ Summarize" for the agent and "Post to
 * #channel" for the huddle's Slack channel.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useTapSize } from "../lib/tapSize";
import { MODEL_EXT, type HuddleLine, type HuddleState } from "@foundation/protocol";
import type { QuickAgent } from "./MeetingLobby";
import { IconLock, IconSend } from "../chat/Icons";
import { Face } from "../components/Face";
import { FLOWFORM } from "../backend/line";
import { LastHuddleSheet, useLastHuddle } from "./LastHuddle";
import { DesktopDownload, JoinControls, MeetingLobby, MeetingConnection } from "./MeetingLobby";
import { MeetingReview, StopReview } from "./MeetingReview";
import { InvitationStatus, TeamSectionCard } from "./MeetingReceipt";
import { sharedHuddleLink } from "../lib/sharedMeeting";
import { MeetingSchedule, SharedSchedule, meetingTime } from "./MeetingSchedule";
import { getState, requestSnap, usePanel } from "../state/store";
import type { PanelMeta } from "../state/store";
import { HuddleRoom, joinedRoom, joinHuddle, leaveHuddle, roomOfCard, useJoinedRoom, useRoom, type RoomView } from "../lib/huddle";
import type { DeviceChoiceOnJoin } from "../lib/huddle";
import { ensureLocalCouncil } from "../lib/startMeetingModels";
import { meetingMember, workSection } from "./meetingCouncil";
import { api, ApiError, SERVER } from "../lib/api";
import { fetchCapabilities, useCapabilities } from "../lib/capabilities";
import { HuddleWork } from "./HuddleWork";
import { spokenRows } from "../lib/spokenRows";
import { useFileSrc } from "../lib/fileSrc";
import { goChat } from "../lib/place";
import { activeBoard } from "../sync/board";
import { askAgent, toast } from "../state/ui";
import { useOnScreen } from "./PanelView";
import { useCalmAdmit } from "../lib/calm";
import { CallControls, CallStage } from "./HuddleCall";
import { MicGlyph, MicOffGlyph } from "./callGlyphs";
import { LatestReplay, ReplayClockButton } from "./ReplayView";
import { MeetingReplay } from "./MeetingReplay";
import { savedHistory, type SavedHuddles } from "../timeline/savedHuddles";
import { deviceSessions } from "../timeline/deviceHistory";
import { recordHuddle } from "../timeline/recordHuddle";
import { openMeetingTimeline } from "../timeline/model";
import { MeetingDock, type MeetingPage as Tab } from "./MeetingStack";
import { MeetingGlyph } from "./MeetingGlyph";
import { AgentPortals, CadControl, findPortal, MeetingCad, PortalControls, PortalHandle } from "./MeetingPortals";

export function HuddleBody({ panel }: { panel: PanelMeta }) {
  const { grids, gridHuddles, loaded } = useCapabilities();
  const liveOnly = !FLOWFORM && grids === "sync";
  if (!FLOWFORM && !loaded) return <div className="huddle-portal" role="status">Checking the huddle server…</div>;
  if (liveOnly && (gridHuddles !== "live" || panel.home === "chat" || panel.meeting?.private || panel.meeting?.teamSection)) {
    return <div className="huddle-body meeting-room"><div className="huddle-portal">
      <div className="huddle-empty-note" role="status">{gridHuddles !== "live"
        ? "This server needs an update to host Grid huddles."
        : "This server supports open Grid huddles only."}</div>
      {gridHuddles !== "live" && <button className="f-pill" onClick={() => void fetchCapabilities(true)}>Check again</button>}
    </div></div>;
  }
  if (!FLOWFORM && panel.meeting?.teamSection) return <TeamSectionCard key={panel.id} portal={panel.id} title={panel.name} />;
  return !FLOWFORM && panel.transcriptOf !== undefined
    ? <MeetingTranscript key={panel.transcriptOf} portal={panel.transcriptOf} />
    : <Portal panel={panel} liveOnly={liveOnly} />;
}

/** Follow the joined room directly. A reader gets text alone without opening a
 * second WebRTC connection. Refresh only while the call is live and in view. */
function MeetingTranscript({ portal }: { portal: string }) {
  const card = usePanel(portal);
  if (card?.meeting?.teamSection) return <TeamSectionCard portal={portal} title={card.name} transcript />;
  return <GridTranscript portal={portal} />;
}

function TranscriptHeading({ title, live, portal }: { title?: string; live: boolean; portal?: string }) {
  return <div className="huddle-head">
    <div>
      <span className={"huddle-status" + (live ? " is-live" : "")}>
        {live ? <span className="f-dot is-ok is-live" /> : <MeetingGlyph name="transcript" />}
        {live ? "Live transcript" : "Transcript"}
      </span>
      {title && <strong className="meeting-source" title={title}>{title}</strong>}
    </div>
    {portal && <button type="button" className="f-pill" aria-label="Go to meeting" onClick={() => requestSnap({ kind: "object", id: portal })}>
      Meeting<MeetingGlyph name="next" />
    </button>}
  </div>;
}

export function TranscriptSpecimen() {
  const start = Date.UTC(2027, 0, 15, 19);
  return <div className="meeting-transcript-sample"><div className="huddle-body meeting-notes">
    <TranscriptHeading title="Airform design review" live />
    <Notes faces canType={false} onSay={() => {}} speech={null} lines={[
      { id: "a", speaker: "Ada Lovelace", at: start, source: "speech", text: "Let’s compare the two samples in daylight before choosing a finish." },
      { id: "b", speaker: "Kai Moreno", at: start + 21000, source: "typed", text: "I’ll bring the blue sample tomorrow." },
      { id: "c", speaker: "Wren", at: start + 29000, source: "agent", text: "- [ ] Photograph each sample in daylight.\n- [ ] Compare the finish.", cardId: "tbl_sample" },
    ]} />
  </div></div>;
}

function GridTranscript({ portal }: { portal: string }) {
  const liveOnly = useCapabilities().grids === "sync";
  const host = useRef<HTMLDivElement>(null);
  const visible = useOnScreen(host, 0.25);
  const board = activeBoard()?.boardId;
  const card = usePanel(portal);
  const joined = useJoinedRoom();
  const here = joined && joined.board === board && joined.huddleId === portal ? joined : null;
  const view = useRoom(here);
  const [session, setSession] = useState<Pick<Session, "started_at" | "ended_at" | "lines"> | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, readAgain] = useState(0);
  const live = !!(card?.huddle?.people?.length || card?.huddle?.liveSince);
  const privateRoom = card?.meeting?.private === true;
  const ended = card?.huddle?.lastEndedAt;
  const path = liveOnly ? `/api/huddles/${encodeURIComponent(portal)}?board=${encodeURIComponent(board ?? "")}`
    : "/api/boards/" + encodeURIComponent(board ?? "") + "/meetings/" + encodeURIComponent(portal) + "/transcript";
  useEffect(() => {
    if (!board || !portal || !visible || here) return;
    if (privateRoom) setSession(undefined);
    setFailed(false);
    let active = true;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      let refresh = live;
      try {
        const current = liveOnly ? (await api<{ sessions: Session[] }>(path)).sessions[0] ?? null
          : (await api<{ session: typeof session }>(path)).session;
        if (!active) return;
        setSession(current);
        retries = 0;
        refresh ||= current?.ended_at === null;
        setFailed(false);
      } catch (error) {
        if (!active) return;
        // A reload may interrupt the first HTTP read. Never retry an access denial.
        if (error instanceof ApiError && (!error.status || error.status >= 500) && retries < 2) {
          timer = setTimeout(read, 500 * ++retries);
          return;
        }
        setFailed(true);
        setSession(undefined);
        return;
      }
      if (active && refresh) timer = setTimeout(read, 3000);
    };
    void read();
    return () => { active = false; clearTimeout(timer); };
  }, [board, portal, visible, here, live, ended, path, privateRoom, attempt, liveOnly]);
  const lines = here ? view.lines : session?.lines ?? [];
  const showLive = here ? view.status === "live" : !failed && (privateRoom ? session?.ended_at === null : live);
  return (
    <div ref={host} className="huddle-body meeting-notes">
      <TranscriptHeading live={showLive} portal={card && (!privateRoom || here || session !== undefined) ? portal : undefined}
        title={!privateRoom || here || session !== undefined ? card?.name ?? "Meeting notes" : undefined} />
      {failed && !here ? <div className="huddle-portal meeting-empty">
        {privateRoom && <IconLock size={20} />}
        <div role="alert" className="huddle-empty-note">Transcript unavailable.</div>
        <button type="button" className="f-pill" onClick={() => readAgain((n) => n + 1)}>Try again</button>
      </div> :
        here && view.status !== "live" && !lines.length ? <div role="status" className="huddle-empty-note">{view.error ?? "Connecting to the transcript…"}</div> :
        here || lines.length ? <Notes faces lines={lines} canType={!!here && view.status === "live"} onSay={(t) => here?.say(t)} speech={here ? view.speech : null} /> :
        <div className="huddle-empty-note meeting-empty meeting-transcript-empty">
          <MeetingGlyph name="transcript" />
          {session === undefined ? "Opening notes…" : session && !showLive ? "No speech or notes in this session." : "Spoken and typed notes will appear here by speaker."}
        </div>}
      <div className="huddle-empty-note meeting-archive-hint">{liveOnly ? "Notes are available while the huddle is live." : privateRoom ? "Only invited people can read these notes." : live ? "Everyone on this grid can read these notes." :
        session ? meetingTime(session.started_at) + " · Earlier sessions are in the portal’s Archive." : "Past meetings stay in Archive."}</div>
    </div>
  );
}

// The WebSocket welcome can arrive after joinHuddle returns. Consume this press only once,
// including when the server renews the same seat, and never send it to a different room.
function quickAdd(room: HuddleRoom, { name, council }: QuickAgent) {
  const ready = async () => {
    const view = room.snapshot();
    if (view.status === "connecting") return;
    off();
    if (view.status !== "live" || !view.sending || joinedRoom() !== room) return;
    if (view.agents.some(a => a.name === name)) return;
    const localVoice = !room.meta.sharedHelpers &&
      await api<{ kokoro: boolean }>("/api/meeting-voice").then(v => v.kokoro, () => false);
    if (joinedRoom() !== room || room.snapshot().status !== "live") return;
    const board = activeBoard();
    if (board?.boardId !== room.board || board.isReadOnly)
      return toast("Return to this meeting’s Grid to invite an agent.");
    if (council) {
      const section = workSection(room.board, board, getState().panels[room.huddleId]);
      if (!section || !meetingMember(board.doc, section, council, name, !!room.meta.sharedHelpers))
        return toast("That Council seat changed. Choose it again.");
    } else if (name !== "Sage" && name !== "Piper") return;
    try {
      await room.inviteAgent(name, {
        ...(council ? { council, gridWork: true } : { helper: name === "Sage" ? "Sage" : "Piper" }),
        voice: localVoice ? "kokoro" : "text",
      });
    } catch (e) { toast(e instanceof Error ? e.message : "Couldn’t add " + name, "bad"); }
  };
  const off = room.subscribe(ready);
  void ready();
}

/** a preview someone is watching stays connected this long after its card leaves the screen, so a look round the grid
 *  comes back to the same picture */
const LINGER_MS = 10_000;

/** true while `on`, and for a while after */
function useLinger(on: boolean, ms: number) {
  const [held, setHeld] = useState(on);
  useEffect(() => {
    if (on) return setHeld(true);
    const t = setTimeout(() => setHeld(false), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return on || held;
}

function Portal({ panel, liveOnly }: { panel: PanelMeta; liveOnly: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const caps = useCapabilities();
  const sharedHelpers = caps.gridHuddleHelpers === true && liveOnly;
  const canSave = caps.gridHuddleHistory === true && liveOnly;
  const [recordMedia, setRecordMedia] = useState(false);
  const board = activeBoard();
  const boardId = board?.boardId ?? "company";
  const sharedLink = liveOnly && caps.gridHuddleLinks && board && !board.isReadOnly
    ? sharedHuddleLink(SERVER || window.location.origin, boardId, panel.id, import.meta.env.DEV) : undefined;
  const me = board?.user.name ?? "me";
  // a channel's huddle shown here is the channel's room (board "chat"): the same call, wherever it is shown
  const where = roomOfCard(panel, boardId);
  const fromChat = panel.home === "chat";
  const joined = useJoinedRoom();
  const inThis = joined?.huddleId === where.huddleId && joined.board === where.board;
  const onScreen = useOnScreen(host, liveOnly || (inThis && !FLOWFORM) ? 0 : 0.25);
  const live = panel.huddle?.people ?? [];
  const grid = !FLOWFORM && !fromChat;
  // Drawn small, the card keeps its people and their pictures where they are; its words rest (meetingStack.css "far").
  const near = useLinger(useOnScreen(host, 0), LINGER_MS);
  // once its people have been looked up, panning away does not send them off
  const [met, setMet] = useState(false);
  useEffect(() => { if (onScreen) setMet(true); }, [onScreen]);
  const privateRoom = grid && panel.meeting?.private === true;
  const sharedLive = live.length > 0 || Boolean(panel.huddle?.liveSince && (!fromChat || !panel.huddle.lastEndedAt));
  const privateCall = privateRoom && inThis;
  const [tab, setTab] = useState<Tab>("room");
  const joinTap = useTapSize();
  const [devices, setDevices] = useState<DeviceChoiceOnJoin>({ mic: true, cam: true });
  const latestDevices = useRef(devices);
  latestDevices.current = devices;
  const [listen, setListen] = useState(false);
  const [chooseAgents, setChooseAgents] = useState(false);
  // Acknowledgement can arrive before the grid's live pin. Begin watching right away.
  const [startedReview, setStartedReview] = useState<string>();
  // Wait for the server before exposing private controls or opening a receive-only stream.
  const path = fromChat || privateRoom ? `/api/huddles/${encodeURIComponent(panel.id)}?board=${encodeURIComponent(boardId)}` : "";
  const [check, retry] = useState(0);
  const [access, setAccess] = useState<{ path: string; state: "granted" | "denied" | "failed"; room?: HuddleState }>();
  const permission = !path ? "granted" : access?.path === path ? access.state : "checking";
  const locked = permission !== "granted";
  useEffect(() => {
    if (!path) { setAccess(undefined); return; }
    let on = true;
    api<{ huddle: { state?: HuddleState } }>(path)
      .then(({ huddle }) => on && setAccess({ path, state: "granted", room: huddle.state }))
      .catch((e) => on && setAccess({ path, state: e instanceof ApiError && (e.status === 403 || e.status === 404) ? "denied" : "failed" }));
    return () => { on = false; };
  }, [path, sharedLive, privateCall, check]);

  // Keep a review we started connected while its organizer moves around the Grid.
  const [watch, setWatch] = useState<HuddleRoom | null>(null);
  const restricted = privateRoom && access?.path === path ? access.room : undefined;
  const previewLive = privateRoom ? Boolean(restricted?.people.length || restricted?.liveSince) : sharedLive;
  const canWatch = !inThis && !locked;
  // a preview starts at a size worth watching, and then stays at any size
  const watchPreview = canWatch && (onScreen || (!FLOWFORM && !!watch && near)) && previewLive && !startedReview;
  const admitted = useCalmAdmit(!FLOWFORM && watchPreview);
  const shouldWatch = canWatch && (!!startedReview || (FLOWFORM ? watchPreview : admitted));
  useEffect(() => {
    if (!shouldWatch) return;
    const r = new HuddleRoom(where.board, where.huddleId, false, { name: me }, { liveOnly, sharedHelpers });
    setWatch(r);
    void r.start();
    return () => {
      r.stop();
      setWatch(null);
      setListen(false);
    };
  }, [shouldWatch, where.board, where.huddleId, me, privateRoom, liveOnly, sharedHelpers]);
  useEffect(() => watch?.setVoice(listen), [watch, listen]);

  const room = inThis ? joined : watch;
  const view = useRoom(room);
  const cad = usePanel(grid ? view.cad : undefined);
  const review = view.review ?? (startedReview ? { sessionId: startedReview, canStop: true } : undefined);
  const wasReview = useRef(false);
  useEffect(() => {
    if (view.review) wasReview.current = true;
    if (view.review !== null || (!wasReview.current && !startedReview)) return;
    wasReview.current = false;
    setStartedReview(undefined);
    setListen(false);
    if (privateRoom) retry((n) => n + 1);
  }, [view.review, startedReview, privateRoom]);
  // The shared grid never lists participants of a private meeting. Once connected, use the room itself.
  const connected = view.status === "live";
  const canPresent = grid && !liveOnly && connected && !!board && !board.isReadOnly && (inThis || !!view.review?.canStop);
  const preview = privateRoom ? restricted : panel.huddle;
  const people = (connected && privateRoom) || !preview?.people.length
    ? [...new Set([...(inThis && view.sending ? [me] : []), ...view.peers.filter((p) => p.sending).map((p) => p.name)])]
    : preview.people;
  // The public Grid roster lists unique names. A joined device has its own seat, even on one account.
  const liveSeats = liveOnly && connected
    ? Number(inThis && view.sending) + view.peers.filter(p => p.sending).length + view.agents.length
    : people.length;
  const isLive = liveOnly && connected ? liveSeats > 0
    : privateCall || !!review || view.agents.length > 0 || (privateRoom && connected ? people.length > 0 : previewLive);
  const last = useLastHuddle(boardId, panel.id, { shared: liveOnly, ended: panel.huddle?.lastEndedAt,
    ask: grid && !isLive && !inThis && !locked && (onScreen || met) && (!liveOnly || (canSave && !privateRoom)) });
  const recording = view.recording ?? (connected && privateRoom ? null : preview?.recording);

  const checkingAgent = useRef(false);
  const join = async (agents: boolean | QuickAgent = false) => {
    if (checkingAgent.current || (inThis && view.status === "connecting")) return;
    let startedWhisper = false;
    if (typeof agents === "object") {
      // Check on the press only. An unavailable seat must not start a room or replace an active call.
      if (joinedRoom()) return toast("Leave your current huddle before starting another one with an agent.");
      if (liveOnly && agents.council) {
        checkingAgent.current = true;
        try {
          const model = await ensureLocalCouncil().catch(() => undefined);
          startedWhisper = !!model?.whisper && /^en\b/i.test(navigator.language);
          if (joinedRoom() || !host.current?.querySelector(".meeting-lobby") || activeBoard() !== board) return;
          const section = workSection(where.board, board, getState().panels[where.huddleId]);
          if (!board || !section || !meetingMember(board.doc, section, agents.council, agents.name, true))
            return toast("That Council seat changed. Choose it again.");
          if (!model) return toast(agents.name + " is on the Council. Start the local Council companion on this computer and try again.");
        } finally {
          checkingAgent.current = false;
        }
      }
    }
    setChooseAgents(agents === true);
    // A retry must respect device and transcription changes made since entering the room.
    const inputs = inThis ? { mic: !view.muted, cam: !view.camOff, transcription: view.transcription } : latestDevices.current;
    const r = await joinHuddle(where.board, where.huddleId, { name: me }, {
      devices: agents ? { cam: false, mic: false, transcription: inputs.transcription ?? (startedWhisper ? "whisper" : undefined) }
        : grid ? inputs : undefined,
      recording: Boolean(recording),
      meta: { name: panel.name, liveOnly, sharedHelpers,
        deviceHistory: grid && canSave && !privateRoom ? recordMedia ? "media" : "actions" : undefined,
        startTake: recordHuddle,
        ...(fromChat && panel.channel ? { channel: panel.channel } : {}) },
    });
    const v = r.snapshot();
    if (typeof agents === "object") quickAdd(r, agents);
    if (v.status === "error") {
      toast(v.error ?? "Couldn't join", "bad");
      leaveHuddle();
    }
  };

  if (locked && privateRoom) {
    return (
      <div ref={host} className="huddle-body meeting-room">
        <div className="huddle-locked" data-huddle-locked>
          <div className="huddle-portal">
            <IconLock size={20} />
            <div className="huddle-empty-title">Invite only</div>
            <div className="huddle-empty-note" role="status">{permission === "checking" ? "Checking your invitation…" :
              permission === "failed" ? "Couldn’t check your invitation." : "Ask the organizer to invite you to this meeting."}</div>
            {permission !== "checking" && <button className="f-pill" onClick={() => { setAccess(undefined); retry((n) => n + 1); }}>Check again</button>}
          </div>
        </div>
      </div>
    );
  }

  if (locked) {
    return (
      <div ref={host} className="huddle-body">
        <div className="huddle-head">
          <span className={`huddle-status${isLive ? " is-live" : ""}`}>
            <span className={`f-dot${isLive ? " is-ok is-live" : ""}`} />
            {isLive ? "Live" : "Ended"}
          </span>
          {panel.huddle?.recording && (
            <span className="huddle-rec" data-tip="Recording">
              <span className="huddle-rec-dot" />
              REC
            </span>
          )}
        </div>
        <div className="huddle-locked" data-huddle-locked>
          <div className="huddle-portal">
            <div className="huddle-empty-title">{panel.name}</div>
            <div className="huddle-empty-note">A huddle from a private conversation. Only the people in that conversation can see who's in it, join or listen.</div>
          </div>
        </div>
      </div>
    );
  }

  // ChatForm and the beta keep the tab strip.
  const said = view.lines.filter((l) => l.source !== "system").length;
  const tabs = !grid && (
    <div className="huddle-tabs" role="tablist">
      {(["room", "notes", "archive"] as Tab[]).map((t) => (
        <button key={t} role="tab" aria-selected={tab === t} className={`huddle-tab${tab === t ? " is-on" : ""}`} onClick={() => setTab(t)}>
          {t === "room" ? "Room" : t === "notes" ? `Notes${said ? ` ${said}` : ""}` : "Archive"}
        </button>
      ))}
    </div>
  );

  const when = Number.isFinite(panel.meeting?.startsAt)
    ? meetingTime(panel.meeting!.startsAt) + " · " + panel.meeting!.durationMinutes + " min"
    : undefined;
  const status = (
    <>
      {liveOnly && room && (view.status === "error" || view.status === "connecting") ? (
        <span className="huddle-status" role="status">{view.status === "error" ? "Disconnected" : view.error || "Connecting…"}</span>
      ) : isLive ? (
        <span className="huddle-status is-live" role="status">
          <span className="f-dot is-ok is-live" />
          {review ? "Agent review" : liveSeats ? `Live · ${liveSeats}` : "Live"}
          {inThis && view.deviceHistory && <span className="meeting-local-status" data-tip="Only this device keeps the section replay. Save to timeline shares your notes and agent replies.">
            {view.deviceHistory === "media" ? " · REC on device" : " · Device timeline"}
          </span>}
        </span>
      ) : (
        <span className="huddle-status">
          <span className="f-dot" />
          Quiet
        </span>
      )}
      {grid && view.uploads > 0 && <span className="meeting-page-name" role="status">Saving…</span>}
      {grid && tab !== "room" && <span className="meeting-page-name">{{ schedule: liveOnly ? "Share and schedule" : "Schedule", notes: "Notes", archive: "Archive", review: "Agent review" }[tab]}</span>}
      {recording && (
        <span className="huddle-rec" data-tip={review ? "Recording the agents’ voices and transcript" : `Recording started by ${recording.by || "someone"}. Use Record to opt out.`}>
          <span className="huddle-rec-dot" />
          REC
        </span>
      )}
      {fromChat && panel.channel ? (
        <button className="huddle-channel" data-tip="This huddle belongs to a ChatForm conversation" onClick={() => goChat("chat", panel.channel!)}>
          ChatForm
        </button>
      ) : (
        panel.channel && (
          <span className="huddle-channel" data-tip="Opened for a Slack channel — its notes can be posted back there">
            Slack
          </span>
        )
      )}
    </>
  );
  const cadControl = canPresent && room && tab === "room" && <CadControl room={room} section={panel.sectionId} />;
  const readOnly = liveOnly && board?.isReadOnly;
  const controls = inThis && joined && view.status === "error" ? (
    <div className="huddle-controls">
      <button className="f-pill is-accent" onClick={() => void join()}>Try again</button>
      <button className="f-pill huddle-leave" onClick={leaveHuddle}>Leave</button>
    </div>
  ) : inThis && joined ? (
    <CallControls chooseAgents={chooseAgents} room={joined} view={view} extra={<>{grid && <PortalControls room={joined} />}{cadControl}{tabs}</>} />
  ) : grid && tab !== "room" ? null : (
    <div className="huddle-controls">
      {fromChat && !isLive ? (
        <span className="huddle-ctl-note">This huddle has ended. Its recordings and transcript are in the Archive.</span>
      ) : (
        <>
          {grid && !review && !readOnly && <JoinControls devices={devices} change={setDevices}
            liveOnly={liveOnly} privateRoom={privateRoom}
            access={!liveOnly || sharedLink ? () => setTab("schedule") : undefined} />}
          {!review && !readOnly && <button ref={joinTap} className="f-pill is-accent huddle-join" onClick={() => void join()}>
            {isLive || privateRoom ? "Join" : "Start the huddle"}
          </button>}
          {watch && (review || view.agents.length > 0 || view.peers.some((p) => p.sending)) && (
            <button className={`f-pill${listen ? " is-primary" : review ? " is-accent" : ""}`} aria-pressed={listen}
              onClick={() => setListen(!listen)}>
              {listen ? "Listening" : "Listen in"}
            </button>
          )}
          {cadControl}
          {review?.canStop && <StopReview key={review.sessionId} board={boardId} portal={panel.id} session={review.sessionId} />}
          {!grid && <span className="huddle-ctl-note">{people.length ? people.join(", ") : joined ? "You’re in another huddle" : "Camera and mic stay off until you join"}</span>}
        </>
      )}
      {!liveOnly && <LatestReplay panel={panel} boardId={boardId} live={isLive} play={grid ? (id, at, review) =>
        privateRoom ? <MeetingReplay session={id} review={review} /> :
        <PlayOnTimeline board={boardId} session={id} at={at} review={review} /> : undefined} />}
      {tabs}
    </div>
  );
  return (
    <div ref={host} className={grid ? "huddle-body meeting-room meeting-stack" : "huddle-body"}>
      {grid && !liveOnly && connected && room && view.agents.length > 0 && <AgentPortals room={room} host={host} canMove={canPresent} />}
      {!grid && <div className="huddle-head">{status}</div>}
      {tab === "schedule" && grid && liveOnly ? (
        <SharedSchedule key={boardId + "/" + panel.id} board={boardId} portal={panel.id} section={panel.sectionId}
          name={panel.name} link={sharedLink} />
      ) : tab === "schedule" && grid ? (
        <MeetingSchedule key={boardId + panel.id} board={boardId} portal={panel.id} name={panel.name} />
      ) : tab === "review" && grid ? (
        <MeetingReview board={boardId} portal={panel.id} privateRoom={privateRoom} live={isLive}
          started={(id) => { setStartedReview(id); setListen(true); setTab("room"); }} />
      ) : tab === "room" ? (
        <>
          {grid && view.status === "error" ? <div className="huddle-portal meeting-unavailable" role="alert">{view.error || "Couldn’t connect to this meeting."}</div> :
            review && !view.agents.length ? <div className="huddle-portal meeting-unavailable" role="status">Connecting to the review…</div> :
            (!grid || inThis || isLive) && <CallStage view={view} inThis={inThis} me={me} live={privateRoom && view.status !== "live" ? [] : people} listen={listen} onScreen={onScreen}
            cad={cad?.sectionId === panel.sectionId && cad.panel === "file" && cad.fileId && MODEL_EXT.test(cad.name) && <MeetingCad card={cad} />}
            findPortal={grid && connected && room ? (id) => findPortal(room, id) : undefined}
            portalHandle={grid && room ? (agent) => (agent ? canPresent : inThis) && <PortalHandle room={room} agent={agent} /> : undefined} />}
          {review && view.agents.length > 0 && <div className="meeting-review-caption wheel-own" role="status">
            {[...view.lines].reverse().find((l) => l.source === "agent")?.text ?? "Preparing the agents’ voices…"}
          </div>}
          {readOnly && !isLive && <div className="huddle-portal">You can watch when someone starts the huddle.</div>}
          {grid && !inThis && !review && !readOnly && view.status !== "error" && (isLive ? <DesktopDownload /> : <MeetingLobby name={panel.name} me={me}
            privateRoom={privateRoom} liveOnly={liveOnly}
            last={last && <LastHuddleSheet last={last} when={day(last.at)} long={duration(last.ms)} open={() => setTab("archive")} />}
            previous={!liveOnly || (canSave && !privateRoom) ? () => setTab("archive") : undefined}
            place={(onScreen || met) && !privateRoom ? { board: boardId, portal: panel.id } : undefined}
            start={sharedHelpers || !liveOnly ? agent => void join(agent) : undefined}
            capture={canSave && !privateRoom ? { media: recordMedia, change: setRecordMedia } : undefined}
            council={sharedHelpers ? () => void join(true) : !liveOnly ? () => setTab("review") : undefined}
            invitation={!liveOnly && panel.meeting && (onScreen || met) && board && !board.isReadOnly ?
              <InvitationStatus board={boardId} portal={panel.id} open={() => setTab("schedule")} /> : undefined} />)}
          {grid && inThis && joined && view.status !== "error" && <MeetingConnection room={joined} view={view} />}
          {grid && (inThis || isLive) && <span className="huddle-far-name" data-ink-kept aria-hidden><span className="f-dot is-ok" /><span>{panel.name}</span></span>}
        </>
      ) : tab === "notes" ? (
        <Notes faces={grid} lines={view.lines} canType={!review && (!liveOnly || inThis) && (room ? view.status === "live" : Boolean(panel.huddle?.lastEndedAt))} onSay={(t) => (room ? room.say(t) : void api(`/api/huddles/${where.huddleId}/lines`, { method: "POST", json: { board: where.board, text: t } }).catch((e) => toast((e as Error).message, "bad")))} speech={inThis ? view.speech : null} />
      ) : (
        liveOnly ? canSave && !privateRoom && <SavedArchive key={JSON.stringify([boardId, panel.id])} board={boardId} portal={panel.id} endedAt={panel.huddle?.lastEndedAt} joined={!!joined} />
          : <Archive panel={panel} boardId={boardId} />
      )}

      {grid ? (
        <MeetingDock portal={panel.id} name={panel.name} page={tab} open={setTab} status={status} said={said} liveOnly={liveOnly} sharedSchedule={!!sharedLink}
          savedArchive={canSave && !privateRoom}
          save={canSave && inThis && room ? {room, view} : undefined}
          privateRoom={privateRoom} when={tab === "room" ? when : undefined} canEdit={!!board && !board.isReadOnly} canReview={!isLive && !inThis}>
          {controls}
        </MeetingDock>
      ) : controls}
    </div>
  );
}

// ---------- notes (the live transcript) ----------

function Notes({ lines, canType, onSay, speech, faces }: { faces?: boolean; lines: HuddleLine[]; canType: boolean; onSay(text: string): void; speech: RoomView["speech"] | null }) {
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [draft, setDraft] = useState("");
  const [unread, setUnread] = useState(false);
  const latest = () => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
    follow.current = true;
    setUnread(false);
  };
  useEffect(() => {
    if (!faces || follow.current || !lines.length) latest();
    else setUnread(true);
  }, [lines.length, faces]);
  return (
    <div className={"huddle-notes" + (faces ? " meeting-conversation" : "")}>
      <div ref={list} className="huddle-lines wheel-own" role={faces ? "log" : undefined}
        aria-label={faces ? "Transcript entries" : undefined} onScroll={faces ? (e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
          if (follow.current) setUnread(false);
        } : undefined}>
        {lines.length === 0 ? (
          <div className="huddle-empty-note">{speech === "on" ? "Listening — what's said appears here, by speaker." : "What's said in the huddle appears here, by speaker. Type a note any time."}</div>
        ) : (
          <Transcript lines={lines} faces={faces} />
        )}
      </div>
      {unread && <button type="button" className="f-pill meeting-latest" onClick={latest}>
        New entries<MeetingGlyph name="next" />
      </button>}
      {speech && speech !== "on" && (
        <div className="huddle-speech-note">
          {speech === "disabled" ? "Turn on transcription in the call bar to speak to agents, or type a note." : speech === "unavailable" ? "Transcription paused. Retry from the call bar." : speech === "test" ? "Test camera · type notes here" : speech === "unsupported" ? "This browser can’t transcribe. Type notes here." : speech === "blocked" ? "Speech recognition is blocked for this site" : "Transcription is paused while you’re muted"}
        </div>
      )}
      {canType && (
        <form
          className="huddle-say"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            follow.current = true;
            onSay(draft);
            setDraft("");
          }}
        >
          <input aria-label="Transcript note" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write a note into the transcript…" />
          {faces && <button type="submit" className="f-pill" disabled={!draft.trim()} aria-label="Add note"><IconSend /></button>}
        </form>
      )}
    </div>
  );
}

export function Transcript({ lines, faces }: { lines: HuddleLine[]; faces?: boolean }) {
  // consecutive lines from one speaker read as one turn
  const turns = useMemo(() => {
    const out: Array<{ speaker: string; at: number; source: HuddleLine["source"]; cardId?: string | null; texts: string[] }> = [];
    for (const l of lines) {
      const last = out[out.length - 1];
      if (last && !last.cardId && !l.cardId && last.speaker === l.speaker && last.source === l.source && l.at - last.at < 90_000) last.texts.push(l.text);
      else out.push({ speaker: l.speaker, at: l.at, source: l.source, cardId: l.cardId, texts: [l.text] });
    }
    return out;
  }, [lines]);
  return (
    <>
      {turns.map((t, i) =>
        t.source === "system" ? (
          <div key={i} className="huddle-line is-system">
            {t.texts.join(" · ")} <time>{clock(t.at)}</time>
          </div>
        ) : (
          <div key={i} className={`huddle-line${t.source === "agent" ? " is-agent" : ""}`}>
            {faces && <Face who={{ name: t.speaker, kind: t.source === "agent" ? "agent" : "person" }} size={28} tip={false} />}
            <div className="huddle-line-head">
              <b>{t.speaker}</b>
              {t.source === "agent" && <i>agent</i>}
              <time>{clock(t.at)}</time>
              {t.source === "typed" && <i>note</i>}
            </div>
            <p>{t.cardId?.startsWith("tbl_") ? spokenRows(t.texts[0]) : t.texts.join(" ")}</p>
            {t.cardId && <HuddleWork card={t.cardId} />}
          </div>
        ),
      )}
    </>
  );
}

// ---------- archive ----------

/** Load only while a person is reading this card. Never fall through to the
 * recording server when another client has changed the shared archive. */
function SavedArchive({ board, portal, joined, endedAt }: { board: string; portal: string; joined: boolean; endedAt?: number | null }) {
  const [data, set] = useState<ReturnType<typeof savedHistory> | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const refresh = () => retry(n => n + 1);
    window.addEventListener("foundation:huddle-saved", refresh);
    return () => window.removeEventListener("foundation:huddle-saved", refresh);
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    void api<SavedHuddles>("/api/grids/" + encodeURIComponent(board) + "/huddle-history",
      { signal: ctrl.signal, cache: "no-store" }).then(async response => {
      const local = await deviceSessions(board).catch(() => []);
      if (ctrl.signal.aborted) return;
      set(savedHistory({ ...response, sessions: response.sessions.filter(s => s.huddle_id === portal) },
        board, null, "all", {}, Date.now(), local.filter(s => s.huddle_id === portal)));
    }).catch(() => { if (!ctrl.signal.aborted) set(null); });
    return () => ctrl.abort();
  }, [board, portal, attempt]);

  return <div className="huddle-archive wheel-own" data-saved-huddles={portal}>
    {!data?.saved.size && <div className="huddle-empty-note" role="status">
      {data === undefined ? "Looking for saved huddles…" : data === null ?
        <>Couldn’t load saved huddles. <button className="f-pill" onClick={() => retry(n => n + 1)}>Retry</button></> :
        endedAt ? `Last Huddle ended ${day(endedAt)}. There’s no recording on this device.` :
        "No saved huddles here yet. Your next section Huddle will appear here."}
    </div>}
    {data && [...data.saved.values()].reverse().map(({ session, lines, agents, deviceId }) => {
      const last = [...lines].reverse().find(l => l.source !== "system");
      return <div key={session.id} className="meeting-saved">
        <strong>{day(session.startedAt)}</strong>
        <span>{deviceId ? data.slice.events.find(e => e.id === session.id)?.text :
          [lines.length === 1 ? "1 saved line" : lines.length + " saved lines", ...agents].join(" · ")}</span>
        {last && <p>{last.speaker} · {last.text}</p>}
        {joined ? <span>Leave the call to replay</span> :
          <button className="f-pill" onClick={() => openMeetingTimeline(board, session.id, session.startedAt, false, tl => {
            if (tl.saved?.get(session.id)?.session.huddleId === portal) return true;
            toast("This saved huddle is no longer available.", "bad");
            return false;
          })}><MeetingGlyph name="clock" />Open on timeline</button>}
      </div>;
    })}
  </div>;
}

function PlayOnTimeline({ board, session, at, review }: { board: string; session: string; at: number; review?: boolean }) {
  return <button type="button" className="f-pill" data-open-meeting-timeline={session}
    onClick={() => openMeetingTimeline(board, session, at, true)}>
    <MeetingGlyph name="clock" /> {review ? "Play review" : "Play on timeline"}
  </button>;
}

interface Session {
  id: string;
  started_at: number;
  ended_at: number | null;
  recordings?: unknown[];
  people: string[];
  lines: HuddleLine[];
  media: Array<{ fileId: string; person: string; startedAt: number; endedAt: number; url: string }>;
}

function Archive({ panel, boardId }: { panel: PanelMeta; boardId: string }) {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const ended = panel.huddle?.lastEndedAt ?? 0;
  const onTimeline = !FLOWFORM && panel.home !== "chat" && !panel.meeting?.private;
  useEffect(() => {
    api<{ sessions: Session[] }>(`/api/huddles/${panel.id}?board=${encodeURIComponent(boardId)}`)
      .then((r) => {
        setSessions(r.sessions);
        setOpen((o) => o ?? r.sessions[0]?.id ?? null);
      })
      .catch(() => setSessions([]));
  }, [panel.id, boardId, ended]);
  const post = (s: Session) =>
    api<{ ts: string }>(`/api/slack/channels/${panel.channel}/huddle-notes`, { method: "POST", json: { board: boardId, huddleId: panel.id, sessionId: s.id } })
      .then(() => toast("Posted the huddle's notes to Slack", "ok"))
      .catch((e) => toast((e as Error).message, "bad"));
  if (!sessions) return <div className="huddle-archive"><div className="huddle-empty-note">Opening the archive…</div></div>;
  if (!sessions.length)
    return (
      <div className="huddle-archive">
        <div className="huddle-empty-note">Past sessions will appear here with participants, notes and recordings.</div>
      </div>
    );
  return (
    <div className="huddle-archive wheel-own">
      {sessions.map((s) => (
        <div key={s.id} className={`huddle-session${open === s.id ? " is-open" : ""}`}>
          <button className="huddle-session-head" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
            {!FLOWFORM && panel.home !== "chat" && <MeetingGlyph name="next" />}
            <b>{day(s.started_at)}</b>
            <span>{s.ended_at ? duration(s.ended_at - s.started_at) : "live now"}</span>
            <span className="huddle-session-people">{s.people.join(", ")}</span>
            <span className="huddle-session-count">{s.lines.filter((l) => l.source !== "system").length} lines{s.media.length ? ` · ${s.media.length} rec` : ""}</span>
          </button>
          {open === s.id && (
            <div className="huddle-session-body">
              {onTimeline && !!s.ended_at && (
                <div className="huddle-session-foot">
                  <PlayOnTimeline board={boardId} session={s.id} at={s.started_at} />
                  {!!s.recordings?.length && <ReplayClockButton panel={panel} boardId={boardId} session={s.id} />}
                </div>
              )}
              {!onTimeline && s.media.length > 0 && (
                <div className="huddle-recordings">
                  {s.media.map((m) => (
                    <figure key={m.fileId}>
                      <FileVideo src={m.url} />
                      <figcaption>
                        {m.person} · {duration(m.endedAt - m.startedAt)}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
              {s.lines.length ? <Transcript lines={s.lines} /> : <div className="huddle-empty-note">Nothing was transcribed.</div>}
              <div className="huddle-session-foot">
                {!FLOWFORM && !onTimeline && !!s.ended_at && <MeetingReplay session={s.id} />}
                <button
                  className="f-pill is-agent"
                  onClick={() =>
                    askAgent(`Read the transcript of the huddle "${panel.name}" (huddle_transcript with huddle ${panel.id}) from ${day(s.started_at)} and write a note beside it: what was decided, action items with owners, and open questions.`)
                  }
                >
                  ✦ Summarize
                </button>
                {panel.channel && panel.home !== "chat" && (
                  <button className="f-pill" onClick={() => void post(s)}>
                    Post notes to Slack
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- bits ----------

export function clock(at: number) {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
export function day(at: number) {
  return new Date(at).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
export function duration(ms: number) {
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))} s`;
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** the mic glyphs, where they always were (the chip imports them from here) */
export const Mic = MicGlyph;
export const MicOff = MicOffGlyph;

/** a recording on the server, loaded with this device's session wherever the server is */
export function FileVideo({ src }: { src: string }) {
  return <video src={useFileSrc(src)} controls preload="metadata" />;
}
