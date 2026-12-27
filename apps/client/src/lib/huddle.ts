/**
 * A huddle room in the browser: the WebRTC mesh behind a video call.
 *
 * People who **join** send their camera and mic to everyone in the room;
 * people who only have it on screen **watch** (receive only, sound off until
 * they ask). Every pair where at least one side sends gets one
 * RTCPeerConnection, negotiated with the "perfect negotiation" pattern
 * (polite/impolite by connection id), so offers that cross never deadlock.
 * The server only relays signalling (/huddle/:board/:huddle) and keeps the
 * roster and archive; media never touches it.
 *
 * A room is named by `{board, huddleId}`: a grid's card (`board` is the grid),
 * or a ChatForm channel's huddle (`board` is "chat", wherever it is shown: its
 * grid cards are views of the same room, so taking it to a grid never
 * renegotiates). `meta` carries what the call is called and its channel.
 *
 * While joined, this browser transcribes its own mic (Web Speech) and sends
 * each finished phrase as a transcript line under the person's name, with
 * interim words as live captions. When someone presses Record, every
 * participant's browser records its own camera + mic — unless they said
 * "don't record me" — and uploads it to the huddle's archive when recording
 * stops or they leave; a screen they share while recording is recorded too,
 * as a second file.
 *
 * One screen share at a time (the server arbitrates): a second video track on
 * its own MediaStream, announced first so receivers know which stream is the
 * screen. Agents seated in the room answer what's said to them: every client
 * plays the same generated clip for a voiced grid seat. Legacy ChatForm
 * seats without recorded clips join the same local queue as shared helpers.
 *
 * One joined room at a time (module singleton), so a call survives moving
 * around Foundation; watch rooms belong to whatever is on screen.
 *
 * `?fakecam` (dev) sends a drawn test pattern and a quiet tone instead of the
 * camera and mic (and a drawn screen instead of getDisplayMedia), so two
 * headless tabs can prove the path end to end.
 */

import { useSyncExternalStore } from "react";
import type { HuddleLine, HuddleWire, MeetingPortal, MeetingSeat } from "@foundation/protocol";
import { toast } from "../state/ui";
import { api, ApiError, openSocket, uploadFile } from "./api";
import { playVoice } from "./meetingAudio";
import { askedMember, councilAnswer, prepareCouncil, warmCouncil } from "./sharedCouncil";
import { openSharedVoice, playSharedVoice, type Speaking } from "./sharedVoice";
import { startWhisper } from "./meetingSpeech";
import { withWebmDuration } from "../utils/webmDuration";
import type { recordHuddle } from "../timeline/recordHuddle";
import { canRelay, receiveRelay, sendRelay } from "./meetingRelay";
import { loadChoice, openLocal, openOne, saveChoice, type DeviceKind, type DeviceState } from "./media";

export type Transcription = "browser" | "whisper" | "off";
export type DeviceChoiceOnJoin = { mic: boolean; cam: boolean; transcription?: Transcription };

export interface PeerView {
  userId?: string;
  relay?: boolean;
  relayed?: boolean;
  id: string;
  name: string;
  color: string;
  sending: boolean;
  muted: boolean;
  camOff: boolean;
  /** said "don't record me" */
  noRec: boolean;
  stream: MediaStream | null;
  /** the screen they share, when they do */
  screen: MediaStream | null;
  state: RTCPeerConnectionState | "new";
}

export type AgentSeat = MeetingSeat;

// Connection ids are assigned per socket. An agent keeps one place across listeners.
export const agentPortalId = (name: string) => "agent:" + name;

export interface RoomView {
  deviceHistory?: "actions" | "media";
  relay?: boolean;
  relayError?: string;
  status: "connecting" | "live" | "closed" | "error";
  error?: string;
  you?: string;
  userId?: string;
  sending: boolean;
  local: MediaStream | null;
  muted: boolean;
  camOff: boolean;
  /** what my microphone and camera are doing (the device chip) */
  mic: DeviceState;
  cam: DeviceState;
  peers: PeerView[];
  captions: Array<{ id: string; name: string; text: string }>;
  lines: HuddleLine[];
  recording: { by: string } | null;
  recordingSelf: boolean;
  uploads: number;
  transcription: Transcription;
  speech: "on" | "off" | "unsupported" | "blocked" | "test" | "disabled" | "unavailable";
  /** who shares a screen now (one at a time) */
  sharing: { id: string; by: string; stream?: string } | null;
  /** The file card this Grid meeting is presenting. */
  cad?: string;
  /** my own shared screen */
  screen: MediaStream | null;
  /** I said "don't record me" */
  noRec: boolean;
  agents: AgentSeat[];
  /** A scripted review has watchers only. Its starter can stop it. */
  review?: { sessionId: string; canStop: boolean } | null;
  /** the agent this browser is speaking aloud right now */
  talking: string | null;
  /** Local playback only. Keep Stop available while the voice is being synthesized. */
  voicePending?: boolean;
  voiceLevel?: () => number;
  /** agents' answers spoken aloud here */
  voice: boolean;
  captionsOn: boolean;
  /** a channel's huddle that ended (the last person left) */
  ended: boolean;
}

/** what a call is called and where it lives, for the chip that follows you (and Back) */
export interface HuddleMeta {
  /** Open shared Grid, recording only this editor's own device. */
  deviceHistory?: "actions" | "media";
  startTake?: typeof recordHuddle;
  name?: string;
  /** Shared Grid rooms have live media and notes, without host services or archives. */
  liveOnly?: boolean;
  sharedHelpers?: boolean;
  /** a ChatForm channel's huddle: its channel */
  channel?: string;
}

interface Peer extends PeerView {
  receiver?: ReturnType<typeof receiveRelay>;
  relayedStream?: MediaStream;
  pc: RTCPeerConnection | null;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  /** stream ids announced as this peer's screen */
  screenIds: Set<string>;
}

type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function speechCtor(): (new () => SpeechRec) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const fakeCam = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("fakecam");

type Recorder = { rec: MediaRecorder; chunks: Blob[]; startedAt: number; t0: number; kind: "camera" | "screen" };

export class HuddleRoom {
  private ws: WebSocket | null = null;
  private opening?: { socket?: WebSocket };
  /** A public identifier for this room in this tab. Every socket still needs its own ticket. */
  private readonly instance?: string;
  private renewable = false;
  private lease?: { delay: number; renew: ReturnType<typeof setTimeout>; expire: ReturnType<typeof setTimeout> };
  private disconnectedTimer?: ReturnType<typeof setTimeout>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private joinTimeout?: ReturnType<typeof setTimeout>;
  private retries = 0;
  private resumePortal?: MeetingPortal;
  private peers = new Map<string, Peer>();
  private portals = new Map<string, MeetingPortal>();
  private portalListeners = new Set<(id: string) => void>();
  private portalTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private subs = new Set<() => void>();
  private view: RoomView;
  private ice: RTCIceServer[] = [];
  private speechRec: SpeechRec | null = null;
  private stopWhisper?: () => void;
  private captionTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastCaption = 0;
  private recorders = new Map<Recorder["kind"], Recorder>();
  private recordingSession?: string;
  private stopFake: (() => void) | null = null;
  private stopFakeScreen: (() => void) | null = null;
  private shareWait: { resolve: () => void; reject: (e: Error) => void } | null = null;
  private screenSenders = new Map<string, RTCRtpSender[]>();
  private signals: Promise<void> = Promise.resolve();
  private closed = false;
  private deviceTake?: ReturnType<typeof recordHuddle>;
  linkReview(id: string) { this.deviceTake?.saved(id); }
  private relayRequested = false;
  private stopRelay?: () => void;
  /** the stream peers receive my tracks on: one id for the whole call, so a track added later joins the same stream on their side */
  private sendStream: MediaStream | null = null;
  /** a track whose device went away: its senders still hold it, so the next one replaces it */
  private lost: Partial<Record<DeviceKind, MediaStreamTrack>> = {};
  meta: HuddleMeta;

  constructor(
    public readonly board: string,
    public readonly huddleId: string,
    public readonly sending: boolean,
    private readonly me: { name: string },
    meta: HuddleMeta = {},
  ) {
    this.meta = meta;
    if (meta.liveOnly) this.instance = globalThis.crypto?.randomUUID?.();
    this.view = {
      status: "connecting",
      sending,
      local: null,
      muted: false,
      camOff: false,
      mic: { state: "off" },
      cam: { state: "off" },
      peers: [],
      captions: [],
      lines: [],
      recording: null,
      recordingSelf: false,
      uploads: 0,
      transcription: "off",
      speech: "off",
      sharing: null,
      screen: null,
      noRec: false,
      agents: [],
      talking: null,
      voice: sending,
      captionsOn: true,
      ended: false,
    };
  }

  // ---------- store ----------

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  };
  snapshot = () => this.view;
  /** The host may use its own TURN credentials. They never go to a guest. */
  guestIce() { return this.ice.slice(); }
  private emit(patch: Partial<RoomView> = {}) {
    this.view = {
      ...this.view,
      ...patch,
      peers: [...this.peers.values()].map(({ id, userId, name, color, sending, muted, camOff, noRec, stream, screen, state, relay, relayedStream }) => ({
        id, userId, name, color, sending, muted, camOff, noRec, screen, relay,
        relayed: !!relayedStream, stream: relayedStream ?? stream, state: relayedStream ? "connected" as const : state,
      })),
    };
    for (const fn of this.subs) fn();
  }

  // ---------- lifecycle ----------

  private readonly depart = () => {
    if (joined === this) leaveHuddle();
    else this.stop();
  };

  private readonly onStorage = (event: StorageEvent) => {
    if (!event.key || (event.key === "foundation-me" && !event.newValue)) this.depart();
  };

  async start(opts: { recording?: boolean; devices?: DeviceChoiceOnJoin } = {}) {
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", this.depart);
      window.addEventListener("foundation-signout", this.depart);
      window.addEventListener("storage", this.onStorage);
    }
    if (this.sending) {
      // each device on its own: a missing or refused camera never costs the microphone, and the
      // call goes ahead with whatever works (the device chip says what didn't, and asks again)
      let tracks: MediaStreamTrack[];
      let mic: DeviceState;
      let cam: DeviceState;
      const devices = opts.devices ?? { mic: true, cam: true };
      const transcription = devices.transcription ?? (this.meta.liveOnly ? "off" : "browser");
      if (fakeCam) {
        tracks = this.fakeStream().getTracks();
        mic = { state: "on", label: "Test tone" };
        cam = { state: "on", label: "Test camera" };
        for (const t of tracks) t.enabled = t.kind === "audio" ? devices.mic : devices.cam;
      } else if (!devices.mic && !devices.cam) {
        tracks = [];
        mic = cam = { state: "off" };
      } else ({ tracks, mic, cam } = await openLocal(devices));
      if (this.closed) {
        for (const t of tracks) t.stop();
        return;
      }
      this.sendStream = new MediaStream(tracks);
      for (const t of tracks) this.watchTrack(t.kind === "audio" ? "mic" : "cam", t);
      this.emit({ local: new MediaStream(tracks), mic, cam, transcription, muted: !devices.mic || mic.state !== "on", camOff: !devices.cam || cam.state !== "on" });
    }
    void this.connect();
    if (!this.meta.liveOnly) {
      this.readTranscript();
      if (this.sending) this.startSpeech();
      // A Grid card is editable. Only the room's authenticated recording signal starts the camera recorder.
      if (this.board === "chat" && this.sending && opts.recording) this.startRecorder("camera");
    }
  }

  private readTranscript() {
    const socket = this.ws;
    api<{ sessions: Array<{ ended_at: number | null; lines: HuddleLine[] }> }>(`/api/huddles/${encodeURIComponent(this.huddleId)}?board=${encodeURIComponent(this.board)}`)
      .then((r) => {
        if (this.closed || (socket && socket !== this.ws)) return;
        const live = r.sessions[0] && !r.sessions[0].ended_at ? r.sessions[0].lines : [];
        const seen = new Set(this.view.lines.map((l) => l.id));
        this.emit({ lines: [...live.filter((l) => !seen.has(l.id)), ...this.view.lines].sort((a, b) => a.at - b.at) });
        this.resumeReviewVoice();
      })
      .catch(() => {});
  }

  private fail(error: string) {
    this.stop();
    this.emit({ status: "error", error });
  }

  // A new seat must negotiate from scratch. Never transfer a screen share to a new seat.
  private resetSeat() {
    this.stopSpeech();
    this.hush();
    this.shareWait?.reject(new Error("Connection lost while sharing."));
    this.stopShare();
    this.resumePortal ??= this.portalOf();
    this.clearPeers();
    this.emit({ status: "connecting", error: "Reconnecting…", you: undefined, sharing: null, captions: [], lines: [] });
  }

  // An open socket can go silent while the server expires our seat. Only the active
  // socket's welcome or a confirmed lease extends these deadlines. Keep media through
  // the handoff, but stop before the server's 75s expiry even if every retry stalls.
  private watchLease(delay?: number) {
    clearTimeout(this.lease?.renew);
    clearTimeout(this.lease?.expire);
    this.lease = undefined;
    if (!this.renewable || delay === undefined || !Number.isInteger(delay) || delay < 30_000 || delay > 50_000) return;
    this.lease = {
      delay,
      renew: setTimeout(() => void this.connect(), delay),
      expire: setTimeout(() => this.fail("Connection lost. Try joining again."), delay + 20_000),
    };
  }

  private reconnect() {
    clearTimeout(this.joinTimeout);
    clearTimeout(this.reconnectTimer);
    // The replacement failed before the original socket expired. Keep the call live.
    if (this.ws) {
      this.reconnectTimer = setTimeout(() => void this.connect(), 5_000);
      return;
    }
    if (this.retries >= 4) return this.fail("Connection lost. Try joining again.");
    if (this.renewable) {
      this.stopSpeech();
      this.emit({ status: "connecting", error: "Reconnecting…" });
    } else this.resetSeat();
    this.reconnectTimer = setTimeout(() => void this.connect(), 500 * 2 ** this.retries++);
  }

  private async connect() {
    if (this.closed || this.opening) return;
    const attempt: { socket?: WebSocket } = {};
    this.opening = attempt;
    if (this.meta.liveOnly) this.joinTimeout = setTimeout(() => {
      this.opening = undefined;
      attempt.socket?.close();
      if (this.ws) this.reconnect();
      else this.fail("The huddle server didn’t respond. Try joining again.");
    }, 15_000);
    let ws: WebSocket;
    try {
      const query = `send=${this.sending ? 1 : 0}&sessionMedia=1` + (this.instance ? `&instance=${this.instance}` : "");
      ws = await openSocket(`/huddle/${encodeURIComponent(this.board)}/${encodeURIComponent(this.huddleId)}`, query);
    } catch (error) {
      if (this.opening !== attempt) return;
      this.opening = undefined;
      if (error instanceof ApiError) {
        if (error.status === 401) return this.fail("Sign in again to join this huddle.");
        if (error.status === 403) return this.fail("You don’t have access to this huddle.");
        if (error.status === 426) return this.fail("Update Foundation to join this huddle.");
        if (error.status > 0 && error.status < 500) return this.fail(error.message);
      }
      if (this.meta.liveOnly) return this.reconnect();
      return this.fail("Couldn't reach the server");
    }
    if (this.opening !== attempt) return void ws.close();
    attempt.socket = ws;
    ws.onmessage = (e) => {
      if (this.closed) return;
      const m = JSON.parse(String(e.data)) as HuddleWire;
      // Keep the old socket until the new server confirms the seat. Never send
      // a leave on a superseded socket: it belongs to the same live call.
      if (this.opening === attempt && m.t === "welcome") {
        this.opening = undefined;
        const old = this.ws;
        this.ws = ws;
        old?.close();
      }
      if (this.ws === ws) void this.onWire(m);
    };
    ws.onclose = (e) => {
      if (this.closed || (this.ws !== ws && this.opening !== attempt)) return;
      if (this.opening === attempt) this.opening = undefined;
      if (this.ws === ws) {
        this.ws = null;
        this.watchLease();
      }
      if (this.meta.liveOnly && !this.view.ended && ((e.code < 4000 && e.code !== 1008) || (e.code === 4411 && this.opening))) {
        // Bound media lifetime without a live signaling connection to less than
        // the server's seat grace period. Access denials never take this path.
        if (!this.ws && this.renewable) this.disconnectedTimer ??= setTimeout(() => this.fail("Connection lost. Try joining again."), 6_000);
        if (!this.opening) this.reconnect();
        return;
      }
      if (e.code === 4410 || this.view.ended) {
        this.stop();
        return this.emit({ status: "closed", ended: true, error: "This huddle has ended" });
      }
      if (e.code === 4401) return this.fail("Sign in again to join this huddle.");
      if (e.code === 4426) return this.fail("Update Foundation to join this huddle.");
      if (e.code === 4403) return this.fail(this.board === "chat"
        ? "This huddle belongs to a conversation you're not in"
        : e.reason || (this.meta.liveOnly ? "You don’t have access to this huddle." : "Sign in with an invited account to join this private meeting."));
      this.fail(e.code === 4404 ? "This huddle was removed" : e.reason || "Connection lost");
    };
  }

  stop() {
    if (this.closed) return;
    this.deviceTake?.stop();
    this.deviceTake = undefined;
    this.closed = true;
    this.watchLease();
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.joinTimeout);
    clearTimeout(this.disconnectedTimer);
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", this.depart);
      window.removeEventListener("foundation-signout", this.depart);
      window.removeEventListener("storage", this.onStorage);
    }
    const pending = this.opening?.socket;
    this.opening = undefined;
    if (this.instance) {
      this.send({ t: "leave" });
      if (pending?.readyState === WebSocket.OPEN) pending.send(JSON.stringify({ t: "leave" }));
    }
    pending?.close();
    this.relayRequested = false;
    this.syncRelay();
    this.stopSpeech();
    this.stopRecorder();
    this.thinking?.controller.abort();
    this.invitations.clear();
    this.hush();
    this.clearPeers();
    for (const t of this.sendStream?.getTracks() ?? []) t.stop();
    for (const t of this.view.local?.getTracks() ?? []) t.stop();
    for (const t of this.view.screen?.getTracks() ?? []) t.stop();
    this.stopFake?.();
    this.stopFakeScreen?.();
    this.ws?.close();
    this.emit({ status: "closed", local: null, screen: null, cad: undefined });
  }

  private clearPeers() {
    for (const p of this.peers.values()) p.pc?.close();
    this.peers.clear();
    this.screenSenders.clear();
    this.signals = Promise.resolve();
    for (const timer of this.portalTimers.values()) clearTimeout(timer);
    this.portalTimers.clear();
    this.portals.clear();
    for (const t of this.captionTimers.values()) clearTimeout(t);
    this.captionTimers.clear();
  }

  private send(m: Record<string, unknown>) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  portalOf(id = this.view.you) {
    return id ? this.portals.get(id) : undefined;
  }

  // Pointer frames update just the moving face, without rerendering every call subscriber.
  onPortal(fn: (id: string) => void) {
    this.portalListeners.add(fn);
    return () => void this.portalListeners.delete(fn);
  }

  private updatePortal(id: string, position: MeetingPortal | null) {
    const before = this.portals.get(id);
    if (before && before.mode !== position?.mode) this.deviceTake?.capturePosition();
    if (position) this.portals.set(id, position);
    else this.portals.delete(id);
    if (before?.mode !== position?.mode) this.emit();
    else for (const fn of this.portalListeners) fn(id);
  }

  setPortal(position: MeetingPortal | null, agent?: string) {
    const { you, status } = this.view;
    if (!you || status !== "live" || this.board === "chat") return;
    if (!this.sending && !(agent && this.view.review?.canStop)) return;
    const id = agent ? agentPortalId(agent) : you;
    const changed = this.portalOf(id)?.mode !== position?.mode;
    this.updatePortal(id, position);
    const send = () => {
      this.portalTimers.delete(id);
      const at = this.portalOf(id) ?? null;
      this.send(agent ? { t: "agent-portal", name: agent, position: at } : { t: "portal", position: at });
    };
    if (changed) {
      clearTimeout(this.portalTimers.get(id));
      send();
    } else if (!this.portalTimers.has(id)) this.portalTimers.set(id, setTimeout(send, 50));
  }

  presentCad(card: string | null) {
    this.send({ t: "meeting-cad", card });
  }

  // This is a per-connection choice. Never send media before the server
  // acknowledges it and another participant has made the same choice.
  setRelay(on: boolean) {
    if (on && (this.closed || !this.sending || this.board === "chat" || this.view.status !== "live" || !canRelay())) return;
    this.relayRequested = on;
    this.send({ t: "relay", on });
    this.syncRelay();
    this.emit({ relay: false, relayError: undefined });
  }

  private relayFailed = (message: string) => {
    if (this.closed || !this.relayRequested) return;
    this.setRelay(false);
    this.emit({ relayError: message });
  };

  private syncRelay(restart = false) {
    let needed = false;
    for (const p of this.peers.values()) {
      if (this.relayRequested && this.view.relay && p.sending && p.relay) {
        needed = true;
      } else {
        p.receiver?.stop();
        p.receiver = undefined;
        p.relayedStream = undefined;
      }
    }
    if (!needed || restart) {
      this.stopRelay?.();
      this.stopRelay = undefined;
    }
    if (needed && !this.stopRelay && this.sendStream) {
      const stop = sendRelay(this.sendStream, (packet) => {
        if (this.relayRequested && this.ws && this.ws.bufferedAmount < 256 * 1024) this.send({ t: "media", packet });
      }, this.relayFailed);
      if (this.relayRequested) this.stopRelay = stop;
      else stop();
    }
  }

  // ---------- signalling ----------

  private async onWire(m: HuddleWire) {
    if (this.closed) return;
    switch (m.t) {
      case "portal":
        if (this.peers.get(m.id)?.sending) this.updatePortal(m.id, m.position);
        break;
      case "agent-portal": {
        const id = agentPortalId(m.name);
        clearTimeout(this.portalTimers.get(id));
        this.portalTimers.delete(id);
        this.updatePortal(id, m.position);
        break;
      }
      case "meeting-cad":
        this.emit({ cad: m.card ?? undefined });
        if (m.error) toast(m.error, "warn");
        break;
      case "relay": {
        if (m.id === this.view.you) {
          this.emit({ relay: this.relayRequested && m.on });
        } else {
          const p = this.peers.get(m.id);
          if (p) p.relay = m.on;
        }
        this.syncRelay();
        this.emit();
        break;
      }
      case "media": {
        const p = this.peers.get(m.from);
        if (!p?.sending || !p.relay || !this.relayRequested || !this.view.relay) break;
        p.receiver ??= receiveRelay((stream) => {
          if (!p.receiver || this.closed) return;
          p.relayedStream = stream;
          this.emit();
        }, this.relayFailed);
        p.receiver.push(m.packet);
        break;
      }
      case "lease":
        if (this.lease) this.watchLease(this.lease.delay);
        break;
      case "welcome": {
        clearTimeout(this.joinTimeout);
        clearTimeout(this.reconnectTimer);
        clearTimeout(this.disconnectedTimer);
        this.disconnectedTimer = undefined;
        this.retries = 0;
        if (this.view.userId && m.userId !== this.view.userId) return this.fail("The signed-in account changed. Join again to share your devices.");
        const resumed = m.resumed && this.view.you === m.you;
        if (this.view.you && !resumed) this.resetSeat();
        if (resumed) {
          // A peer may have gone away between sockets. Reconcile the roster
          // without renegotiating healthy connections or replacing their streams.
          const present = new Set(m.peers.map((p) => p.id));
          for (const id of this.peers.keys()) if (!present.has(id)) this.removePeer(id);
        }
        // Larger delays overflow a browser timer and can rotate the socket immediately.
        const rotate = m.rotateAfterMs ?? 0;
        this.renewable = !!this.instance && Number.isInteger(rotate) && rotate >= 10_000 && rotate <= 2_147_483_647;
        this.watchLease(m.leaseAfterMs);
        if (this.renewable) this.reconnectTimer = setTimeout(() => void this.connect(), rotate);
        this.ice = m.ice as RTCIceServer[];
        this.emit({ status: "live", error: undefined, you: m.you, userId: m.userId });
        // A text-only review has agent tiles and no WebRTC endpoint.
        for (const p of m.peers) if (!p.reviewHost) this.addPeer(p.id, p.name, p.color, p.sending, p.noRec, p.muted, p.camOff, p.userId);
        this.send({ t: "state", sending: this.sending, muted: this.view.muted, camOff: this.view.camOff });
        if (this.view.noRec) this.send({ t: "optout", on: true });
        if (this.meta.liveOnly) {
          if (!this.deviceTake && this.meta.deviceHistory && this.sending) {
            try {
              this.deviceTake = this.meta.startTake?.(this, this.meta.deviceHistory === "media", deviceHistory => {
                if (!this.closed && this.view.deviceHistory !== deviceHistory) this.emit({ deviceHistory });
              });
            }
            catch { toast("Couldn’t start the device recording.", "warn"); }
          }
          this.readTranscript();
          if (this.sending) this.startSpeech();
          if (this.resumePortal) this.setPortal(this.resumePortal);
          this.resumePortal = undefined;
        }
        break;
      }
      case "peer-joined":
        if (m.reviewHost) break;
        this.addPeer(m.id, m.name, m.color, m.sending, false, false, false, m.userId);
        break;
      case "peer-left":
        this.removePeer(m.id);
        break;
      case "peer-state": {
        const p = this.peers.get(m.id);
        if (p) {
          p.sending = m.sending;
          if (!m.sending) this.portals.delete(m.id);
          this.syncRelay();
          p.muted = Boolean(m.muted);
          p.camOff = Boolean(m.camOff);
          if (m.noRec !== undefined) p.noRec = Boolean(m.noRec);
          this.emit();
        }
        break;
      }
      case "signal": {
        // one at a time, in order: a candidate handled while the description before it is still being set is lost
        const data = m.data as { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
        this.signals = this.signals.then(() => this.onSignal(m.from, data)).catch(() => {});
        break;
      }
      case "line":
        if (!this.view.lines.some((l) => l.id === m.line.id)) {
          this.emit({ lines: [...this.view.lines, m.line] });
          if (this.meta.sharedHelpers && this.invitations.size) void this.consult(m.line);
        }
        break;
      case "caption":
        this.showCaption(m.from, m.name, m.text);
        break;
      case "recording":
        this.recordingSession = m.on ? m.sessionId : undefined;
        this.emit({ recording: m.on ? { by: m.by } : null });
        if (this.sending) {
          if (m.on) {
            this.startRecorder("camera");
            if (this.view.screen) this.startRecorder("screen");
          } else this.stopRecorder();
        }
        break;
      case "sharing":
        this.onSharing(m);
        break;
      case "review":
        this.emit({ review: m.sessionId ? { sessionId: m.sessionId, canStop: m.canStop } : null });
        break;
      case "agents":
        if (this.thinking && !m.agents.some(a => a.invitation === this.thinking?.invitation)) this.thinking.controller.abort();
        this.emit({ agents: m.agents });
        break;
      case "agent-says":
        if (this.meta.sharedHelpers || (!m.voice && this.board === "chat")) {
          // this computer spoke it while it was being written
          const heard = this.heard?.name === m.name && this.heard.text === m.text;
          this.heard = undefined;
          if (heard) return;
          if (!this.quiet && this.view.voice && this.pendingSpeech.length < 4) {
            this.pendingSpeech.push({ name: m.name, text: m.text });
            this.speakNext();
          }
          return;
        }
        if (!this.quiet && this.view.voice && m.voice && m.voice !== "text") {
          this.playAgent(m.id, m.name);
        }
        break;
      case "agent-hush":
        this.waitingLine = undefined;
        this.thinking?.controller.abort();
        this.hush();
        break;
      case "ended":
        this.emit({ ended: true });
        break;
    }
  }

  private removePeer(id: string) {
    const p = this.peers.get(id);
    p?.pc?.close();
    p?.receiver?.stop();
    this.peers.delete(id);
    this.portals.delete(id);
    this.screenSenders.delete(id);
    this.syncRelay();
    this.emit({ captions: this.view.captions.filter((c) => c.id !== id) });
  }

  private addPeer(id: string, name: string, color: string, sending: boolean, noRec = false, muted = false, camOff = false, userId?: string) {
    const existing = this.peers.get(id);
    if (existing) {
      Object.assign(existing, { userId, name, color, sending, muted, camOff, noRec });
      this.emit();
      return;
    }
    const you = this.view.you ?? "";
    const p: Peer = { id, userId, name, color, sending, muted, camOff, noRec, stream: null, screen: null, state: "new", pc: null, polite: you < id, makingOffer: false, ignoreOffer: false, screenIds: new Set() };
    if (this.view.sharing?.id === id && this.view.sharing.stream) p.screenIds.add(this.view.sharing.stream);
    this.peers.set(id, p);
    // a connection only where media flows one way or the other
    if (this.sending || sending) this.connectPeer(p);
    this.emit();
  }

  private connectPeer(p: Peer) {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    p.pc = pc;
    // Two cameras joining at once used to make competing first offers. Rolling
    // one back can strand its ICE candidates. Only one sender opens the pair.
    const waitsForOffer = this.sending && p.sending && p.polite;
    pc.onnegotiationneeded = async () => {
      if (waitsForOffer && !pc.remoteDescription) return;
      try {
        p.makingOffer = true;
        await pc.setLocalDescription();
        this.send({ t: "signal", to: p.id, data: { description: pc.localDescription } });
      } catch (e) {
        console.warn("huddle: offer failed", e);
      } finally {
        p.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => candidate && this.send({ t: "signal", to: p.id, data: { candidate } });
    pc.ontrack = ({ track, streams }) => {
      const s = streams[0];
      if (s && p.screenIds.has(s.id)) {
        p.screen = s;
        track.onended = () => {
          if (p.screen === s) p.screen = null;
          this.emit();
        };
      } else {
        p.stream = s ?? p.stream ?? new MediaStream();
        if (!p.stream.getTracks().includes(track)) p.stream.addTrack(track);
      }
      this.emit();
    };
    pc.onconnectionstatechange = () => {
      p.state = pc.connectionState;
      if (pc.connectionState === "failed") pc.restartIce();
      this.emit();
    };
    const send = this.sendStream;
    if (send) for (const t of send.getTracks()) pc.addTrack(t, send);
    if (this.sending && p.sending && !waitsForOffer) {
      for (const kind of ["audio", "video"]) {
        if (!send?.getTracks().some((track) => track.kind === kind)) pc.addTransceiver(kind, { direction: "recvonly" });
      }
    }
    // a screen I'm sharing reaches whoever arrives later too
    const scr = this.view.screen;
    if (scr) this.screenSenders.set(p.id, scr.getTracks().map((t) => pc.addTrack(t, scr)));
  }
  private async onSignal(from: string, data: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    const p = this.peers.get(from);
    if (!p) return;
    if (!p.pc) this.connectPeer(p);
    const pc = p.pc!;
    try {
      if (data.description) {
        const collision = data.description.type === "offer" && (p.makingOffer || pc.signalingState !== "stable");
        p.ignoreOffer = !p.polite && collision;
        if (p.ignoreOffer) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === "offer") {
          await pc.setLocalDescription();
          this.send({ t: "signal", to: p.id, data: { description: pc.localDescription } });
        }
      } else if (data.candidate) {
        try {
          await pc.addIceCandidate(data.candidate);
        } catch (e) {
          if (!p.ignoreOffer) throw e;
        }
      }
    } catch (e) {
      console.warn("huddle: signalling", e);
    }
  }

  // ---------- controls ----------

  setMuted(muted: boolean) {
    // unmuting with no microphone yet: ask for one (a person's press)
    if (!muted && !this.sendStream?.getAudioTracks().length) return void this.retryDevice("mic");
    for (const t of this.view.local?.getAudioTracks() ?? []) t.enabled = !muted;
    this.emit({ muted });
    this.send({ t: "state", sending: this.sending, muted, camOff: this.view.camOff });
    if (muted) this.stopSpeech();
    else this.startSpeech();
  }

  setCamOff(camOff: boolean) {
    if (!camOff && !this.sendStream?.getVideoTracks().length) return void this.retryDevice("cam");
    for (const t of this.view.local?.getVideoTracks() ?? []) t.enabled = !camOff;
    this.emit({ camOff });
    this.send({ t: "state", sending: this.sending, muted: this.view.muted, camOff });
  }

  // ---------- devices ----------

  private readonly inputRequest = { mic: 0, cam: 0 };

  /** A choice replaces a track without unmuting. An explicit retry turns that device on. */
  useDevice(kind: DeviceKind, deviceId: string) {
    return this.changeInput(kind, deviceId, false);
  }

  retryDevice(kind: DeviceKind) {
    return this.changeInput(kind, loadChoice()[kind], true);
  }

  private async changeInput(kind: DeviceKind, deviceId: string | undefined, turnOn: boolean) {
    if (!this.sending || fakeCam || this.closed) return;
    const request = ++this.inputRequest[kind];
    const { track, state } = await openOne(kind, deviceId, !turnOn);
    if (this.closed || this.inputRequest[kind] !== request) return void track?.stop();
    if (!track) {
      // A failed switch must not report an active microphone as disconnected.
      const prior = this.view[kind];
      const input = kind === "mic" ? "microphone" : "camera";
      return this.emit({ [kind]: prior.state === "on"
        ? { ...prior, message: `Couldn’t switch. Still using ${prior.label || "the current " + input}.` }
        : state });
    }
    this.attach(kind, track, turnOn);
    if (!turnOn) saveChoice({ [kind]: deviceId });
  }

  private attach(kind: DeviceKind, track: MediaStreamTrack, turnOn = false) {
    const send = (this.sendStream ??= new MediaStream());
    const old = (kind === "mic" ? send.getAudioTracks() : send.getVideoTracks())[0];
    const prev = old ?? this.lost[kind];
    delete this.lost[kind];
    const muted = kind === "mic" && turnOn ? false : this.view.muted;
    const camOff = kind === "cam" && turnOn ? false : this.view.camOff;
    track.enabled = kind === "mic" ? !muted : !camOff;
    for (const p of this.peers.values()) {
      if (!p.pc || p.pc.connectionState === "closed") continue;
      const sender = prev ? p.pc.getSenders().find((x) => x.track === prev) : undefined;
      if (sender) void sender.replaceTrack(track).catch((e) => console.warn("huddle: replace track", e));
      else p.pc.addTrack(track, send);
    }
    if (old) {
      send.removeTrack(old);
      old.onended = null;
      old.stop();
    }
    send.addTrack(track);
    this.syncRelay(true);
    this.watchTrack(kind, track);
    const changed = muted !== this.view.muted || camOff !== this.view.camOff;
    this.emit({ local: new MediaStream(send.getTracks()), [kind]: { state: "on", label: track.label, deviceId: track.getSettings().deviceId }, muted, camOff });
    if (changed) this.send({ t: "state", sending: this.sending, muted, camOff });
    if (kind === "mic" && !muted) {
      this.stopSpeech();
      this.startSpeech();
    }
    // a recording of the old tracks ends with them; the next part starts on the new ones
    const r = this.recorders.get("camera");
    if (r) {
      this.recorders.delete("camera");
      if (r.rec.state !== "inactive") r.rec.stop();
      this.startRecorder("camera");
    } else if (this.view.recording && !this.view.noRec) this.startRecorder("camera");
  }

  /** a device unplugged (or taken by the system): say so, and keep its senders for the next one */
  private watchTrack(kind: DeviceKind, track: MediaStreamTrack) {
    track.onended = () => {
      if (this.closed || !this.sendStream?.getTracks().includes(track)) return;
      this.sendStream.removeTrack(track);
      this.lost[kind] = track;
      const patch: Partial<RoomView> = { local: new MediaStream(this.sendStream.getTracks()), [kind]: { state: "none", message: `The ${kind === "mic" ? "microphone" : "camera"} was disconnected. Pick another, or plug it back in and press Ask again.` } };
      if (kind === "mic") patch.muted = true;
      else patch.camOff = true;
      this.emit(patch);
      this.send({ t: "state", sending: this.sending, muted: this.view.muted, camOff: this.view.camOff });
      if (kind === "mic") this.stopSpeech();
    };
  }

  /** ask everyone in the room to record themselves (or stop) */
  setRecording(on: boolean) {
    this.send({ t: "recording", on });
  }

  /** "don't record me": my recorder never starts (and stops now if it runs); everyone sees I opted out */
  setNoRec(on: boolean) {
    this.emit({ noRec: on });
    this.send({ t: "optout", on });
    if (on) this.stopRecorder();
    else if (this.view.recording && this.sending) {
      this.startRecorder("camera");
      if (this.view.screen) this.startRecorder("screen");
    }
  }

  /** a typed line in the transcript */
  say(text: string) {
    if (!text.trim()) return;
    if (this.ws?.readyState === WebSocket.OPEN) this.send({ t: "line", text, source: "typed" });
    else void api(`/api/huddles/${this.huddleId}/lines`, { method: "POST", json: { board: this.board, text } });
  }

  setCaptions(on: boolean) {
    this.emit({ captionsOn: on });
  }

  get localName() { return this.me.name; }

  private quiet = false;

  /** The master Sound control also silences generated audio, preserving the separate agent preference. */
  setQuiet(quiet: boolean) {
    this.quiet = quiet;
    if (quiet) this.hush();
  }

  /** agents' answers, spoken aloud in this browser (or not) */
  setVoice(on: boolean) {
    if (!on) this.hush();
    this.emit({ voice: on });
    if (on) this.resumeReviewVoice();
  }

  /** Listen in partway through the current recording, even in a one-line review. */
  private resumeReviewVoice() {
    if (this.closed || this.quiet || !this.view.review || !this.view.voice || this.stopVoice) return;
    const line = this.view.lines[this.view.lines.length - 1];
    if (line?.audio && this.view.agents.some((a) => a.name === line.speaker && a.state === "talking"))
      this.playAgent(line.id, line.speaker, line.at);
  }

  private playAgent(id: string, name: string, startedAt?: number) {
    this.stopVoice?.();
    this.emit({ talking: name });
    this.stopVoice = playVoice(id, () => {
      this.stopVoice = undefined;
      this.emit({ talking: null });
    }, undefined, startedAt);
  }

  // ---------- screen share ----------

  /** share a screen (one per room: refused while someone else shares, with who) */
  async startShare(): Promise<void> {
    if (!this.sending || this.view.screen) return;
    const screen = fakeCam ? this.fakeScreen() : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false });
    if (this.closed) return void screen.getTracks().forEach((t) => t.stop());
    try {
      await new Promise<void>((resolve, reject) => {
        this.shareWait = { resolve, reject };
        this.send({ t: "share", on: true, stream: screen.id });
        setTimeout(() => reject(new Error("The server didn't answer")), 5000);
      });
    } catch (e) {
      screen.getTracks().forEach((t) => t.stop());
      this.stopFakeScreen?.();
      throw e;
    } finally {
      this.shareWait = null;
    }
    for (const t of screen.getVideoTracks()) t.onended = () => this.stopShare();
    this.emit({ screen });
    for (const p of this.peers.values()) {
      if (!p.pc) continue;
      this.screenSenders.set(p.id, screen.getTracks().map((t) => p.pc!.addTrack(t, screen)));
    }
    if (this.view.recording && !this.view.noRec) this.startRecorder("screen");
  }

  stopShare() {
    const screen = this.view.screen;
    if (!screen) return;
    const r = this.recorders.get("screen");
    if (r) {
      this.recorders.delete("screen");
      if (r.rec.state !== "inactive") r.rec.stop();
    }
    for (const [id, senders] of this.screenSenders) {
      const pc = this.peers.get(id)?.pc;
      for (const s of senders) {
        try {
          pc?.removeTrack(s);
        } catch {
          /* closed */
        }
      }
    }
    this.screenSenders.clear();
    screen.getTracks().forEach((t) => t.stop());
    this.stopFakeScreen?.();
    this.stopFakeScreen = null;
    this.send({ t: "share", on: false });
    this.emit({ screen: null });
  }

  private onSharing(m: Extract<HuddleWire, { t: "sharing" }>) {
    const you = this.view.you;
    if (this.shareWait) {
      if (m.id === you) this.shareWait.resolve();
      else if (m.id) this.shareWait.reject(new Error(`${m.by} is sharing their screen`));
    }
    if (m.id && m.stream) this.peers.get(m.id)?.screenIds.add(m.stream);
    if (!m.id) for (const p of this.peers.values()) p.screen = null;
    this.emit({ sharing: m.id && m.by ? { id: m.id, by: m.by, ...(m.stream ? { stream: m.stream } : {}) } : null });
  }

  // ---------- agents ----------

  private invitations = new Set<string>();
  private thinking?: { invitation: string; controller: AbortController; /** when a line that named nobody was asked */ overheard?: number };
  /** said while an agent was thinking: it is asked next (the last such line) */
  private waitingLine?: HuddleLine;

  /** you have begun to speak: the agent you invited reads its notes meanwhile, when there is one it can only be */
  private listenAhead() {
    const mine = this.view.agents.filter(a => a.council && a.hostPeer === this.view.you && a.invitation && this.invitations.has(a.invitation));
    if (mine.length === 1 && !this.thinking && !this.closed) void prepareCouncil(mine[0], this.view.lines, this.board, this.huddleId).catch(() => {});
  }

  private async consult(line: HuddleLine) {
    const { agents, you, lines, talking, userId, peers } = this.view;
    const alone = peers.every(p => !p.sending || (p.userId && p.userId === userId));
    const asked = askedMember(line, { agents, you, lines, speaking: Boolean(talking), alone }, this.invitations);
    if (!asked?.member.invitation || !this.sending) return;
    const { member, named } = asked;
    if (this.thinking) {
      this.waitingLine = line;
      // they were still talking: what they said so far is in the notes, and the question is the whole of it
      if (this.thinking.overheard && Date.now() - this.thinking.overheard < 8000) this.thinking.controller.abort();
      return;
    }
    const controller = new AbortController();
    this.thinking = { invitation: member.invitation!, controller, overheard: named ? undefined : Date.now() };
    const mood = (state: "thinking" | "listening") => this.emit({
      agents: this.view.agents.map(a => a.invitation === member.invitation ? { ...a, state } : a),
    });
    mood("thinking");
    try {
      // nobody else is there to hear it later than you do: it speaks each sentence as it is written
      let early = alone;
      const text = await councilAnswer(asked, line, this.view.lines, this.board, this.huddleId, controller.signal,
        alone ? (sentence) => { early = early && !controller.signal.aborted && this.sayEarly(member.name, sentence); } : undefined);
      if (controller.signal.aborted || !this.sending || this.closed) return;
      if (this.ws?.readyState !== WebSocket.OPEN) throw new Error("Reconnecting. Ask again when the call resumes.");
      this.finishEarly(text);
      this.send({ t: "council-answer", board: this.board, council: member.council, text,
        invitation: member.invitation, request_id: line.id });
    } catch (err) {
      this.dropEarly();
      if (!controller.signal.aborted) toast(err instanceof Error ? err.message : "Council unavailable.", "bad");
    } finally {
      if (controller.signal.aborted) this.dropEarly();
      if (this.thinking?.controller === controller) {
        this.thinking = undefined;
        if (!this.closed) mood("listening");
        const next = this.waitingLine;
        this.waitingLine = undefined;
        if (next && !this.closed) void this.consult(next);
      }
    }
  }

  private async changeHelper(t: "invite-helper" | "dismiss-helper", name: string) {
    if (this.closed || !this.sending || this.ws?.readyState !== WebSocket.OPEN) throw new Error("Join the huddle first.");
    if (t === "invite-helper") this.watchInvitation(name);
    this.send({ t, name });
  }

  // Both Quick Add and the in-call picker need a roster acknowledgement on shared Grids.
  // Forget it on leave, or as soon as the guest joins, even if they leave again immediately.
  private watchInvitation(name: string, invitation?: string) {
    const timer = setTimeout(() => {
      unsubscribe();
      if (this.closed || !this.sending || this.view.status !== "live") return;
      toast(name + " hasn’t joined yet. Try inviting them again from the call bar.", "warn");
    }, 6000);
    const unsubscribe = this.subscribe(() => {
      if (this.view.status === "live" && this.sending &&
          !this.view.agents.some(a => invitation ? a.invitation === invitation : a.name === name)) return;
      clearTimeout(timer);
      unsubscribe();
    });
  }

  /** seat an agent in the room (a person's press) */
  inviteAgent(name: string, options?: Pick<AgentSeat, "helper" | "topics" | "voice" | "gridWork" | "council"> & { confirmVoice?: boolean }) {
    if (this.meta.sharedHelpers && options?.council) {
      if (this.closed || !this.sending || this.ws?.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Join the huddle first."));
      const request_id = crypto.randomUUID();
      this.invitations.add(request_id);
      this.watchInvitation(name, request_id);
      warmCouncil();
      this.send({ t: "invite-council", board: this.board, request_id, council: options.council });
      return Promise.resolve();
    }
    if (this.meta.sharedHelpers) return this.changeHelper("invite-helper", name);
    return api(`/api/huddles/${this.huddleId}/agents`, { method: "POST", json: { board: this.board, name, ...options } });
  }
  dismissAgent(name: string) {
    if (this.meta.sharedHelpers) return this.changeHelper("dismiss-helper", name);
    return api(`/api/huddles/${this.huddleId}/agents`, { method: "POST", json: { board: this.board, name, remove: true } });
  }
  /** Stop: the agent's turn ends and everyone stops speaking it */
  stopAgents() {
    this.waitingLine = undefined;
    this.thinking?.controller.abort();
    this.hush();
    this.send({ t: "agent-stop" });
  }

  private stopVoice?: () => void;
  private pendingSpeech: Array<{ name: string; text: string }> = [];

  private speakNext() {
    if (this.closed || this.quiet || !this.view.voice || this.stopVoice) return;
    const line = this.pendingSpeech.shift();
    if (!line) return;
    this.emit({ voicePending: true });
    this.stopVoice = playSharedVoice(line.name, line.text, () => {
      this.stopVoice = undefined;
      this.emit({ talking: null, voicePending: false, voiceLevel: undefined });
      this.speakNext();
    }, 1, voiceLevel => this.emit({ talking: line.name, voicePending: false, voiceLevel }));
  }

  /** What an agent has begun to say on this computer, before the room has its line. */
  private early?: { name: string; said: string; voice: Speaking };
  private heard?: { name: string; text: string };

  /** false when it can't be said now (someone is speaking, the sound is off): the room's line is said in its turn */
  private sayEarly(name: string, sentence: string) {
    if (this.closed || this.quiet || !this.view.voice) return false;
    if (!this.early) {
      if (this.stopVoice) return false;
      this.emit({ voicePending: true });
      const voice = openSharedVoice(name, () => {
        this.early = undefined;
        this.stopVoice = undefined;
        this.emit({ talking: null, voicePending: false, voiceLevel: undefined });
        this.speakNext();
      }, 1, voiceLevel => this.emit({ talking: name, voicePending: false, voiceLevel }));
      this.stopVoice = voice.stop;
      this.early = { name, said: "", voice };
    }
    this.early.said = (this.early.said + " " + sentence).trim();
    this.early.voice.say(sentence);
    return true;
  }

  /** the whole answer is here: what has not been said yet follows, and the room's own line of it is not said again */
  private finishEarly(text: string) {
    const early = this.early;
    if (!early) return;
    if (!text.startsWith(early.said)) return this.dropEarly();
    this.early = undefined;
    const rest = text.slice(early.said.length).trim();
    if (rest) early.voice.say(rest);
    this.heard = { name: early.name, text };
    early.voice.finish();
  }

  /** the answer will not come: what was begun stops */
  private dropEarly() {
    if (!this.early) return;
    this.early.voice.stop();
    this.early = this.stopVoice = undefined;
    this.emit({ talking: null, voicePending: false, voiceLevel: undefined });
    this.speakNext();
  }

  private hush() {
    this.early = undefined;
    this.pendingSpeech = [];
    this.stopVoice?.();
    this.stopVoice = undefined;
    if (this.view.talking || this.view.voicePending) this.emit({ talking: null, voicePending: false, voiceLevel: undefined });
  }

  // ---------- captions and transcript (this browser's own mic) ----------

  private showCaption(id: string, name: string, text: string) {
    const rest = this.view.captions.filter((c) => c.id !== id);
    this.emit({ captions: text ? [...rest, { id, name, text }] : rest });
    clearTimeout(this.captionTimers.get(id));
    this.captionTimers.set(
      id,
      setTimeout(() => this.emit({ captions: this.view.captions.filter((c) => c.id !== id) }), 3500),
    );
  }

  /** Select a recognizer without opening a device. A muted participant must still press Unmute. */
  setTranscription(transcription: Transcription) {
    if (!this.sending || this.closed || this.view.status !== "live") return;
    this.stopSpeech();
    this.emit({ transcription, speech: "off" });
    this.startSpeech();
  }

  private spokenLine(text: string) {
    if (this.closed || !this.sending || this.view.muted || this.view.speech !== "on") return;
    this.send({ t: "line", source: "speech", text });
  }

  private startSpeech() {
    if (this.meta.liveOnly && this.view.status !== "live") return;
    if (this.view.transcription === "off") return this.emit({ speech: "disabled" });
    if (this.speechRec || this.stopWhisper || this.view.muted || this.closed || fakeCam) {
      if (fakeCam) this.emit({ speech: "test" });
      return;
    }
    if (this.view.transcription === "whisper") {
      if (!this.view.local?.getAudioTracks().length) return this.emit({ speech: "unavailable" });
      this.emit({ speech: "on" });
      this.stopWhisper = startWhisper(this.view.local, this.board, this.huddleId,
        (text) => this.spokenLine(text),
        () => { this.stopWhisper = undefined; this.emit({ speech: "unavailable" }); }, this.meta.liveOnly, () => this.listenAhead());
      return;
    }
    const Ctor = speechCtor();
    if (!Ctor) {
      this.emit({ speech: "unsupported" });
      return;
    }
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    rec.onresult = (e) => {
      if (this.speechRec !== rec || this.view.muted) return;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript.trim();
        if (!text) continue;
        if (r.isFinal) {
          this.spokenLine(text);
          this.showCaption(this.view.you ?? "me", this.me.name, "");
        } else interim += `${text} `;
      }
      if (interim && Date.now() - this.lastCaption > 250) {
        this.lastCaption = Date.now();
        this.send({ t: "caption", text: interim.trim() });
        this.showCaption(this.view.you ?? "me", this.me.name, interim.trim());
      }
    };
    rec.onerror = (e) => {
      if (this.speechRec !== rec || e.error === "no-speech") return;
      this.speechRec = null;
      this.emit({ speech: e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : "unavailable" });
    };
    rec.onend = () => {
      // the engine stops after silence; keep listening while joined and unmuted
      if (this.speechRec !== rec) return;
      setTimeout(() => {
        if (this.speechRec === rec && !this.closed) {
          try {
            rec.start();
          } catch {
            /* already started */
          }
        }
      }, 250);
    };
    this.speechRec = rec;
    try {
      rec.start();
      this.emit({ speech: "on" });
    } catch {
      this.speechRec = null;
      this.emit({ speech: "unsupported" });
    }
  }

  private stopSpeech() {
    this.stopWhisper?.();
    this.stopWhisper = undefined;
    const rec = this.speechRec;
    this.speechRec = null;
    rec?.abort();
    if (this.view.speech === "on") this.emit({ speech: "off" });
  }

  // ---------- recording: each person records themselves (and the screen they share) ----------

  private startRecorder(kind: Recorder["kind"]) {
    const stream = kind === "camera" ? this.view.local : this.view.screen;
    if (this.view.noRec || this.recorders.has(kind) || !stream?.getTracks().length || typeof MediaRecorder === "undefined") return;
    const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: kind === "screen" ? 1_200_000 : 700_000 });
    // t0 is the monotonic clock at start; start to stop is the recording's length
    // (it's never paused), written into the WebM so the archive's player can seek.
    const r: Recorder = { rec, chunks: [], startedAt: Date.now(), t0: performance.now(), kind };
    rec.onstart = () => (r.t0 = performance.now());
    rec.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
    const sessionId = this.recordingSession;
    rec.onstop = () => void this.upload(r.chunks, rec.mimeType || "video/webm", r.startedAt, performance.now() - r.t0, kind, sessionId);
    rec.start(5000);
    this.recorders.set(kind, r);
    this.emit({ recordingSelf: true });
  }

  private stopRecorder() {
    for (const r of this.recorders.values()) if (r.rec.state !== "inactive") r.rec.stop();
    this.recorders.clear();
    if (this.view.recordingSelf) this.emit({ recordingSelf: false });
  }

  private async upload(chunks: Blob[], mime: string, startedAt: number, durationMs: number, kind: Recorder["kind"], sessionId?: string) {
    if (!chunks.length) return;
    const endedAt = startedAt + Math.round(durationMs);
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    const type = mime.split(";")[0];
    const stamp = new Date(startedAt).toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const name = `huddle-${this.me.name.replace(/\W+/g, "-").toLowerCase()}${kind === "screen" ? "-screen" : ""}-${stamp}.${ext}`;
    this.emit({ uploads: this.view.uploads + 1 });
    try {
      // Chrome's WebM has no Duration; write one in. On any failure this is the original bytes.
      const raw = new Blob(chunks, { type });
      const file = new File([ext === "webm" ? await withWebmDuration(raw, durationMs) : raw], name, { type });
      // Let the server choose the audience before the first byte is archived.
      if (this.board !== "chat") {
        if (!sessionId) throw new Error("Missing recording session.");
        const query = new URLSearchParams({ board: this.board, sessionId, startedAt: String(startedAt), endedAt: String(endedAt), kind });
        await api(`/api/huddles/${this.huddleId}/media?${query}`, { method: "POST", body: file });
        return;
      }
      const up = await uploadFile(file, this.board);
      await api(`/api/huddles/${this.huddleId}/recordings`, { method: "POST", json: { board: this.board, fileId: up.id, sessionId, startedAt, endedAt, kind } });
    } catch (e) {
      console.warn("huddle: recording upload failed", e);
    } finally {
      this.emit({ uploads: this.view.uploads - 1 });
    }
  }

  // ---------- dev: a drawn camera, a drawn screen ----------

  private fakeStream(): MediaStream {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 360;
    const g = c.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    const tone = (v: string) => css.getPropertyValue(v).trim() || "#325bb4";
    const t0 = performance.now();
    let raf = 0;
    const draw = () => {
      const t = (performance.now() - t0) / 1000;
      // Keep the moving target inside the square crop of a two-person tile.
      // The portal labels each face. Any text in the feed would mirror locally.
      const phase = t * 1.5 + this.me.name.charCodeAt(0);
      const x = 320 + 72 * Math.cos(phase);
      const y = 180 + 62 * Math.sin(phase * 1.5);
      g.fillStyle = tone("--color-panel");
      g.fillRect(0, 0, 640, 360);
      g.fillStyle = tone("--color-mist");
      g.globalAlpha = 0.24;
      for (let i = 0; i < 640; i += 20) {
        for (let j = 0; j < 360; j += 20) g.fillRect(i, j, 2, 2);
      }
      g.strokeStyle = tone("--color-pulse");
      for (let i = 0; i < 6; i++) {
        g.globalAlpha = 0.46 - i * 0.065;
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(x, y, 46 + i * 14 + 6 * Math.sin(phase - i / 3), 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
      const orb = g.createRadialGradient(x - 14, y - 14, 2, x, y, 40);
      orb.addColorStop(0, tone("--color-raise"));
      orb.addColorStop(0.76, tone("--color-pulse"));
      orb.addColorStop(1, tone("--color-frost"));
      g.fillStyle = orb;
      g.beginPath();
      g.arc(x, y, 38, 0, Math.PI * 2);
      g.fill();
      raf = window.setTimeout(draw, 66) as unknown as number;
    };
    draw();
    const video = c.captureStream(15);
    const ac = new AudioContext();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    gain.gain.value = 0.02;
    osc.frequency.value = 220 + Math.random() * 220;
    const dest = ac.createMediaStreamDestination();
    osc.connect(gain).connect(dest);
    osc.start();
    this.stopFake = () => {
      clearTimeout(raf);
      osc.stop();
      void ac.close();
    };
    return new MediaStream([...video.getVideoTracks(), ...dest.stream.getAudioTracks()]);
  }

  private fakeScreen(): MediaStream {
    const c = document.createElement("canvas");
    c.width = 1280;
    c.height = 720;
    const g = c.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    const tone = (v: string, d: string) => css.getPropertyValue(v).trim() || d;
    const t0 = performance.now();
    let timer = 0;
    const draw = () => {
      const t = (performance.now() - t0) / 1000;
      g.fillStyle = tone("--color-abyss", "white");
      g.fillRect(0, 0, 1280, 720);
      g.strokeStyle = tone("--color-line-strong", "gray");
      for (let x = 0; x < 1280; x += 80) g.strokeRect(x, 0, 80, 720);
      g.fillStyle = tone("--color-agent", "purple");
      g.fillRect(140 + Math.sin(t) * 60, 200, 420, 240);
      g.fillStyle = tone("--color-frost", "black");
      g.font = "600 40px system-ui";
      g.fillText(`${this.me.name}'s screen`, 60, 100);
      timer = window.setTimeout(draw, 100) as unknown as number;
    };
    draw();
    const s = c.captureStream(10);
    this.stopFakeScreen = () => clearTimeout(timer);
    return s;
  }
}

// ---------- the one room you're in ----------

let joined: HuddleRoom | null = null;
const joinedSubs = new Set<() => void>();

function emitJoined() {
  for (const fn of joinedSubs) fn();
}

export function joinedRoom() {
  return joined;
}

export function onJoinedChange(fn: () => void) {
  joinedSubs.add(fn);
  return () => joinedSubs.delete(fn);
}

// the browser checks read the joined call's state (like __chatform)
if (typeof window !== "undefined") (window as unknown as { __huddle?: () => RoomView | null }).__huddle = () => joined?.snapshot() ?? null;

export function useJoinedRoom(): HuddleRoom | null {
  return useSyncExternalStore(onJoinedChange, joinedRoom);
}

export async function joinHuddle(board: string, huddleId: string, me: { name: string }, opts: { recording?: boolean; meta?: HuddleMeta; devices?: DeviceChoiceOnJoin } = {}) {
  if (joined?.huddleId === huddleId && joined.board === board && !["closed", "error"].includes(joined.snapshot().status)) {
    if (opts.meta) joined.meta = { ...joined.meta, ...opts.meta };
    return joined;
  }
  leaveHuddle();
  const room = new HuddleRoom(board, huddleId, true, me, opts.meta);
  joined = room;
  emitJoined();
  await room.start(opts);
  return room;
}

export function leaveHuddle() {
  const r = joined;
  joined = null;
  r?.stop();
  emitJoined();
}

/** the room a grid's huddle card stands for: its own, or (a view of a channel's huddle) the channel's on board "chat" */
export function roomOfCard(panel: { id: string; home?: "chat" }, boardId: string): { board: string; huddleId: string } {
  return { board: panel.home === "chat" ? "chat" : boardId, huddleId: panel.id };
}

const closedView: RoomView = {
  status: "closed",
  sending: false,
  local: null,
  muted: false,
  camOff: false,
  mic: { state: "off" },
  cam: { state: "off" },
  peers: [],
  captions: [],
  lines: [],
  recording: null,
  recordingSelf: false,
  uploads: 0,
  transcription: "off",
  speech: "off",
  sharing: null,
  screen: null,
  noRec: false,
  agents: [],
  talking: null,
  voice: false,
  captionsOn: true,
  ended: false,
};
const noop = () => () => {};

export function useRoom(room: HuddleRoom | null): RoomView {
  return useSyncExternalStore(room ? room.subscribe : noop, room ? room.snapshot : () => closedView);
}

/** Nearby lobbies only need changes to the agents, never mic levels or interim captions. */
export function useLiveAgents(room: HuddleRoom | null) {
  return useSyncExternalStore(room ? room.subscribe : noop, () => {
    const view = room?.snapshot();
    return view?.status === "live" ? view.agents : closedView.agents;
  });
}
