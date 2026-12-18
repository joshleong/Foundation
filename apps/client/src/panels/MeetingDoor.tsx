import { useEffect, useState } from "react";
import { CHAT_REMOTE, CHAT_SERVER, openChatSocket } from "../chat/server";
import { api, fetchFile, openSocket } from "../lib/api";
import { useJoinedRoom, useRoom, type HuddleRoom } from "../lib/huddle";
import { toast } from "../state/ui";
import { meetingAddress } from "./MeetingShare";
import "./meetingDoor.css";

type Knock = { attempt: string; from: string; email: string; name: string };
type Signal = Knock & { t: string; kind: string; room: string; body?: string; you?: string };
type Guest = Knock & { phase: "waiting" | "connecting" | "joined"; end: () => void; admit: () => void };
const MAX_GUESTS = 5;

// ChatForm carries only the initial negotiation. Each approved caller's
// ordered data channel then carries the regular huddle signalling protocol.
function listen(room: HuddleRoom, parent: string, host: string, code: string, show: (rows: Guest[]) => void) {
  const guests = new Map<string, Guest>();
  const signals = new Map<string, (m: Signal) => void>();
  let closed = false;
  let socket: WebSocket | undefined;
  let ping = 0;
  let retry = 0;
  let backoff = 1000;
  function publish() { if (!closed) show([...guests.values()]); }
  function post(g: Knock, kind: string, body?: string) {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ t: "meet", to: g.from, room: code, attempt: g.attempt, kind, body }));
  }
  function knock(m: Signal) {
    if (guests.size >= MAX_GUESTS || [...guests.values()].some(g => g.from === m.from)) return;
    const { name, email, attempt, from } = m;
    let pc: RTCPeerConnection | undefined;
    let link: RTCDataChannel | undefined;
    let local: WebSocket | undefined;
    const ice: RTCIceCandidateInit[] = [];
    let timer = window.setTimeout(end, 60_000);
    function end() {
      if (!guests.delete(attempt)) return;
      clearTimeout(timer);
      signals.delete(attempt);
      if (guest.phase !== "joined") post(m, "decline");
      local?.close();
      link?.close();
      pc?.close();
      publish();
    }
    const guest: Guest = { name, email, attempt, from, phase: "waiting", end, admit: () => void admit().catch(end) };
    guests.set(attempt, guest);
    publish();
    async function admit() {
      if (guest.phase !== "waiting") return;
      guest.phase = "connecting";
      publish();
      clearTimeout(timer);
      timer = window.setTimeout(() => { end(); toast("Couldn’t establish a direct guest connection."); }, 30_000);
      const peer = pc = new RTCPeerConnection({ iceServers: room.guestIce() });
      const channel = link = peer.createDataChannel("huddle");
      peer.onconnectionstatechange = () => { if (peer.connectionState === "failed") end(); };
      channel.onclose = channel.onerror = end;
      channel.onopen = () => {
        void openSocket("/huddle/" + encodeURIComponent(room.board) + "/" + encodeURIComponent(room.huddleId),
          "guestOf=" + encodeURIComponent(parent)).then((ws) => {
          if (channel.readyState !== "open") return ws.close();
          local = ws;
          ws.onopen = () => ws.send(JSON.stringify({ name: name.slice(0, 80) }));
          ws.onclose = end;
          channel.onmessage = ({ data }) => {
            if (typeof data !== "string" || data.length > 32000 || ws.readyState !== WebSocket.OPEN) return;
            try {
              const msg = JSON.parse(data);
              if (["signal", "state", "line"].includes(msg.t)) ws.send(data);
            } catch { /* ignore malformed guest messages */ }
          };
          ws.onmessage = ({ data }) => {
            if (channel.readyState !== "open") return;
            const msg = JSON.parse(data);
            if (msg.t === "welcome") {
              clearTimeout(timer);
              guest.phase = "joined";
              publish();
            }
            if (["welcome","peer-joined","peer-left","peer-state","signal","line","recording","sharing","agent-hush","ended"].includes(msg.t))
              channel.send(data);
            if (msg.t === "agent-says" && msg.voice && msg.voice !== "text")
              void sendVoice(channel, msg.id).catch(() => {});
          };
        }).catch(end);
      };
      peer.onicecandidate = ({ candidate }) => { if (candidate) post(m, "ice", JSON.stringify(candidate)); };
      let chain = Promise.resolve();
      signals.set(attempt, (event) => {
        chain = chain.then(async () => {
          if (event.kind === "answer" && !peer.remoteDescription) {
            await peer.setRemoteDescription({ type: "answer", sdp: event.body });
            for (const c of ice) await peer.addIceCandidate(c);
          } else if (event.kind === "ice" && event.body) {
            const c = JSON.parse(event.body);
            if (peer.remoteDescription) await peer.addIceCandidate(c);
            else if (ice.length < 64) ice.push(c);
          }
        }).catch(end);
      });
      await peer.setLocalDescription(await peer.createOffer());
      post(m, "offer", peer.localDescription!.sdp);
    }
  }
  async function connect() {
    if (closed) return;
    try {
      const ws = await openChatSocket("/chat");
      if (closed) return ws.close();
      socket = ws;
      ws.onclose = reconnect;
      ws.onmessage = ({ data }) => {
        const m: Signal = JSON.parse(data);
        if (m.t === "hello") {
          if (m.you !== host) {
            ws.onclose = null;
            ws.close();
            return toast("Sign in to the ChatForm account that made this link.");
          }
          ws.send(JSON.stringify({ t: "meet", room: code, kind: "listen" }));
          ping = window.setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('{"t":"ping"}'); }, 24_000);
          backoff = 1000;
        }
        if (m.t !== "meet" || m.room !== code || m.from === host) return;
        const guest = guests.get(m.attempt);
        if (!guest && m.kind === "knock") return knock(m);
        if (!guest || guest.from !== m.from) return;
        if (m.kind === "cancel") guest.end();
        else signals.get(m.attempt)?.(m);
      };
    } catch { reconnect(); }
  }
  function reconnect() {
    clearInterval(ping);
    if (closed) return;
    retry = window.setTimeout(connect, backoff);
    backoff = Math.min(30_000, backoff * 2);
  }
  void connect();
  return () => {
    closed = true;
    clearInterval(ping);
    clearTimeout(retry);
    for (const guest of guests.values()) guest.end();
    socket?.close();
  };
}

async function sendVoice(channel: RTCDataChannel, id: string) {
  const r = await fetchFile("/api/meeting-voice/" + encodeURIComponent(id));
  if (!r.ok || channel.readyState !== "open") return;
  const audio = await r.arrayBuffer();
  if (audio.byteLength > 4_000_000 || channel.bufferedAmount > 1_000_000 || channel.readyState !== "open") return;
  channel.send(JSON.stringify({ t: "voice", mime: r.headers.get("content-type") }));
  for (let i = 0; i < audio.byteLength; i += 16384) channel.send(audio.slice(i, i + 16384));
  channel.send('{"t":"voice-end"}');
}

export function MeetingDoor() {
  const room = useJoinedRoom();
  return CHAT_REMOTE && room && room.board !== "chat" && !room.meta.liveOnly ? <Admissions room={room} /> : null;
}

function Admissions({ room }: { room: HuddleRoom }) {
  const { you, status } = useRoom(room);
  const [rows, set] = useState<Guest[]>([]);
  const [changes, update] = useState(0);
  const [expanded, expand] = useState(false);
  useEffect(() => {
    if (!you || status !== "live") return;
    const path = meetingAddress(room.board, room.huddleId);
    let active = true;
    let close: (() => void) | undefined;
    const onChange = (e: Event) => { if ((e as CustomEvent).detail === path && !close) update(n => n + 1); };
    window.addEventListener("meeting-link", onChange);
    void api<{ link: string }>(path).then(({ link }) => {
      const url = new URL(link);
      const match = /^\/meet\/(u_[a-f0-9]+)\/([a-f0-9-]+)$/.exec(url.pathname);
      if (active && match && url.origin === CHAT_SERVER) close = listen(room, you, match[1], match[2], set);
    }).catch(() => {});
    return () => { active = false; close?.(); set([]); window.removeEventListener("meeting-link", onChange); };
  }, [room, status, you, changes]);
  if (!rows.length) return null;
  const waiting = rows.some(g => g.phase !== "joined");
  return <aside className="meeting-door" aria-label="Meeting guests" aria-live="polite">
    {!waiting && <button className="f-pill" aria-expanded={expanded} onClick={() => expand(!expanded)}>{rows.length} {rows.length === 1 ? "guest" : "guests"}</button>}
    {(waiting || expanded) && rows.map(g => <div key={g.attempt}>
      <strong>{g.name}{g.phase === "waiting" ? " wants to join" : g.phase === "connecting" ? " is connecting…" : ""}</strong>
      <small>{g.email}</small>
      {g.phase === "waiting" && <><small>Guests see the call and new notes. Their camera and mic stay out of the archive.</small>
        <button className="f-pill is-accent" onClick={g.admit}>Admit</button></>}
      <button className="f-pill" onClick={g.end}>{g.phase === "waiting" ? "Decline" : "Disconnect"}</button>
    </div>)}
  </aside>;
}
