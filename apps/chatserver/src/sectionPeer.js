// One call per pair of browser tabs. Only the authenticated presence list can
// add a peer. /chat authenticates the account and routes to all of its tabs.
export function createMesh({ room, me, clientId, stream, onTrack, onLost, onStatus, socketTicket }) {
  const local = /^(localhost|.*\.localhost|127\.[\d.]+|\[::1\])$/.test(location.hostname);
  const iceServers = local || location.protocol !== "https:" ? [] : [{ urls: "stun:stun.l.google.com:19302" }];
  const peers = new Map();
  let socket, retry, ready = false, closed = false, status;

  function report() {
    if (closed) return;
    const active = [...peers.values()].filter(p => p.pc?.connectionState === "connected").length;
    const message = !ready ? "Connecting to the meeting…" : !peers.size ? "Waiting for others" :
      active === peers.size ? "Connected" : "Connecting to participants…";
    if (status !== message) onStatus(status = message);
  }

  function signal(p, kind, payload) {
    if (!ready || socket.readyState !== WebSocket.OPEN) return;
    const body = JSON.stringify({ from: clientId, to: p.peer.clientId, ...payload });
    socket.send(JSON.stringify({ t: "meet", room, to: p.peer.id, attempt: p.attempt, kind, body }));
  }

  function describe(p) {
    // The relay caps envelopes at 7200 bytes. Retry from the current SDP,
    // which includes gathered ICE, instead of replaying each candidate.
    const sdp = p.pc.localDescription?.sdp;
    if (!sdp) return;
    const round = ++p.round;
    p.sentAt = Date.now();
    const parts = sdp.match(/[\s\S]{1,4000}/g);
    parts.forEach((text, index) => signal(p, p.caller ? "offer" : "answer", { round, index, count: parts.length, text }));
  }

  function reset(p) {
    const pc = p.pc;
    p.pc = null;
    p.partial = p.attempt = null;
    p.pending = [];
    pc?.close();
    if (p.remote) {
      p.remote = null;
      onLost(p.peer);
    }
  }

  function open(p, attempt) {
    const pc = p.pc = new RTCPeerConnection({ iceServers });
    p.attempt = attempt;
    p.since = Date.now();
    p.round = 0;
    p.pending = [];
    pc.onicecandidate = ({ candidate }) => {
      if (p.pc === pc && candidate && p.round) signal(p, "ice", { candidate });
    };
    pc.ontrack = ({ track }) => {
      if (p.pc !== pc) return;
      p.remote ??= new MediaStream();
      p.remote.addTrack(track);
      onTrack(p.peer, p.remote);
    };
    pc.onconnectionstatechange = () => {
      if (p.pc !== pc) return;
      if (pc.connectionState === "disconnected") p.since = Date.now();
      report();
    };
    return pc;
  }

  const trackFor = kind => stream?.getTracks().find(t => t.kind === kind && t.readyState === "live");
  async function publish(p, pc) {
    await pc.setLocalDescription();
    // Include the initial host candidates in SDP. Trickle slower candidates
    // afterward to stay within the relay's per-socket message budget.
    if (pc.iceGatheringState !== "complete") await new Promise(resolve => setTimeout(resolve, 150));
    if (pc !== p.pc) return;
    describe(p);
  }

  async function dial(p) {
    const pc = open(p, crypto.randomUUID());
    for (const kind of ["audio", "video"]) {
      const track = trackFor(kind);
      pc.addTransceiver(track || kind, { direction: "sendrecv" });
    }
    await publish(p, pc);
  }

  async function receive(p, { kind, attempt }, part) {
    if (kind === "ice") {
      if (attempt !== p.attempt || !part.candidate?.candidate) return;
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(part.candidate).catch(() => {});
      else if (p.pending.length < 32) p.pending.push(part.candidate);
      return;
    }
    if (kind !== (p.caller ? "answer" : "offer")) return;
    if (p.caller && (attempt !== p.attempt || p.pc?.remoteDescription)) return;
    const { round, count, index, text } = part;
    if (!Number.isInteger(round) || !Number.isInteger(count) || count < 1 || count > 8 || !Number.isInteger(index) ||
        index < 0 || index >= count || typeof text !== "string" || text.length > 4000) return;
    if (p.partial?.attempt !== attempt || p.partial.round !== round || p.partial.pieces.length !== count)
      p.partial = { attempt, round, pieces: Array(count).fill(null) };
    const pieces = p.partial.pieces;
    pieces[index] = text;
    if (pieces.includes(null)) return;
    p.partial = null;
    // An answer acknowledges a complete offer. If the answer was dropped,
    // a repeated offer gets the same answer without replacing the call.
    if (!p.caller && p.attempt === attempt) return describe(p);
    if (!p.caller) {
      reset(p);
      open(p, attempt);
    }
    const pc = p.pc;
    await pc.setRemoteDescription({ type: kind, sdp: pieces.join("") });
    if (pc !== p.pc) return;
    if (!p.caller) {
      // Reserve both slots even with no capture permission. Later device
      // changes use replaceTrack without another round of negotiation.
      for (const transceiver of pc.getTransceivers()) {
        const track = trackFor(transceiver.receiver.track.kind);
        transceiver.direction = "sendrecv";
        if (track) await transceiver.sender.replaceTrack(track);
        if (pc !== p.pc) return;
      }
      await publish(p, pc);
    }
    for (const candidate of p.pending.splice(0)) await pc.addIceCandidate(candidate).catch(() => {});
  }

  function enqueue(p, work) {
    p.queue = p.queue.then(() => {
      if (peers.get(p.peer.clientId) === p) return work();
    }).catch(() => {
      if (peers.get(p.peer.clientId) === p) reset(p);
      report();
    });
    return p.queue;
  }

  function maintain() {
    if (!ready || closed) return;
    for (const p of peers.values()) {
      if (!p.caller || p.pc?.connectionState === "connected") continue;
      enqueue(p, () => {
        const state = p.pc?.connectionState;
        if (state === "connected") return;
        if (state === "failed" || Date.now() - p.since > (state === "disconnected" ? 8000 : 20000)) reset(p);
        if (!p.pc) return dial(p);
        if (!p.pc.remoteDescription && Date.now() - p.sentAt > 2000) describe(p);
      });
    }
    report();
  }

  async function connect() {
    if (closed) return;
    let ws;
    try {
      // An embedded call gets a fresh one-use ticket for this socket only.
      const url = new URL("/chat", location.origin.replace(/^http/, "ws"));
      if (socketTicket) {
        const { ticket } = await socketTicket();
        if (closed) return;
        if (!ticket || typeof ticket !== "string") throw new Error("Missing socket ticket");
        url.searchParams.set("ticket", ticket);
      }
      ws = socket = new WebSocket(url);
    } catch {
      if (!closed) {
        onStatus("Reconnecting to the meeting…");
        retry = setTimeout(connect, 2000);
      }
      return;
    }
    ws.onmessage = ({ data }) => {
      if (closed || ws !== socket) return;
      try {
        const m = JSON.parse(data);
        if (m.t === "hello") {
          if (m.you !== me.id) {
            close();
            onStatus("Your sign-in changed. Rejoin the meeting.");
            return;
          }
          ws.send(JSON.stringify({ t: "meet", kind: "listen", room }));
          ready = true;
          maintain();
          return;
        }
        if (!ready || m.t !== "meet" || m.room !== room || m.to !== me.id ||
            typeof m.attempt !== "string" || !/^[a-zA-Z0-9_-]{8,64}$/.test(m.attempt)) return;
        const part = JSON.parse(m.body);
        const p = peers.get(part.from);
        if (p && m.from === p.peer.id && part.to === clientId) enqueue(p, () => receive(p, m, part));
      } catch { /* Ignore unrelated or malformed signalling. */ }
    };
    ws.onclose = () => {
      if (closed || ws !== socket) return;
      ready = false;
      report();
      retry = setTimeout(connect, 1500);
    };
    report();
  }

  const pulse = setInterval(maintain, 3000);
  const heartbeat = setInterval(() => {
    if (ready && socket.readyState === WebSocket.OPEN) socket.send('{"t":"ping"}');
  }, 25000);
  function close() {
    if (closed) return;
    closed = true;
    ready = false;
    clearTimeout(retry);
    clearInterval(pulse);
    clearInterval(heartbeat);
    socket?.close();
    peers.forEach(reset);
    peers.clear();
  }
  connect();

  return {
    sync(roster) {
      if (closed) return;
      const next = new Map(roster.filter(peer => peer.id && peer.clientId && peer.clientId !== clientId)
        .map(peer => [peer.clientId, peer]));
      for (const [id, p] of peers) {
        if (next.get(id)?.id !== p.peer.id) {
          peers.delete(id);
          reset(p);
        }
      }
      for (const [id, peer] of next) {
        const p = peers.get(id);
        if (p) p.peer = peer;
        else peers.set(id, { peer, caller: clientId < id, queue: Promise.resolve() });
      }
      maintain();
    },
    async refreshTracks() {
      await Promise.all([...peers.values()].map(p => enqueue(p, async () => {
        const pc = p.pc;
        if (!pc) return;
        for (const { sender, receiver } of pc.getTransceivers()) {
          const track = trackFor(receiver.track.kind) || null;
          if (pc !== p.pc) return;
          if (sender.track !== track) await sender.replaceTrack(track);
        }
      })));
    },
    close,
  };
}
