// A standalone guest lobby. The host never supplies executable code, a
// destination to fetch or anything except call signalling and media.
"use strict";
const byId = id => document.getElementById(id);
const [host, room] = location.pathname.split("/").slice(2);
const iceServers = location.protocol === "https:" ? [{urls:"stun:stun.l.google.com:19302"}] : [];
const peers = new Map();
const statusText = message => { byId("status").textContent = message; };
const valid = /^u_[0-9a-f]{16}$/.test(host) && /^[0-9a-f-]{36}$/.test(room);
let account, socket, attempt, bridge, link, local, myId, selfVideo, poll, timeout, repeat, player;
let audio = [], mime = "", pendingIce = [], ended = false;
async function check() {
  if (account || ended) return;
  try {
    const r = await fetch("/api/meet", {cache:"no-store"});
    if (!r.ok) throw Error();
    account = await r.json();
    clearInterval(poll);
    byId("signin").hidden = true;
    if (account.id === host) {
      byId("account").textContent = "This is your link. Start the call on its Foundation grid to admit guests.";
      return;
    }
    byId("account").textContent = "Joining as " + account.name;
    byId("devices").hidden = false;
  } catch {
    byId("account").textContent = "Use your team’s ChatForm account, then return to this tab.";
    byId("signin").hidden = false;
  }
}
if (valid) {
  void check();
  byId("signin").onclick = () => { clearInterval(poll); poll = setInterval(check, 3500); };
  window.addEventListener("focus", check);
} else byId("account").textContent = "This link is incomplete. Ask the host for a new one.";

function signal(kind, body) {
  if (socket?.readyState === WebSocket.OPEN)
    socket.send(JSON.stringify({t:"meet", kind, to:host, room, attempt, body}));
}
function send(m) { if (link?.readyState === "open") link.send(JSON.stringify(m)); }
function finish(message) {
  if (ended) return;
  ended = true;
  clearInterval(poll);
  clearInterval(repeat);
  clearTimeout(timeout);
  signal("cancel");
  socket?.close();
  link?.close();
  bridge?.close();
  peers.forEach(p => p.pc.close());
  local?.getTracks().forEach(t => t.stop());
  silence();
  byId("lobby").hidden = byId("live").hidden = byId("leave").hidden = byId("rec").hidden = true;
  byId("stage").replaceChildren();
  statusText(message);
  const retry = document.createElement("button");
  retry.textContent = "Return to lobby";
  retry.onclick = () => location.reload();
  byId("status").after(retry);
}
const lost = () => finish("The host disconnected. Return to the lobby to try again.");
window.addEventListener("pagehide", () => finish("You left the meeting."));
byId("leave").onclick = () => finish("You left the meeting.");
byId("join").onclick = () => {
  byId("join").disabled = true;
  byId("leave").hidden = false;
  byId("leave").textContent = "Cancel";
  statusText("Waiting for the host to admit you…");
  attempt = crypto.randomUUID();
  socket = new WebSocket(location.origin.replace(/^http/, "ws") + "/chat");
  let queue = Promise.resolve();
  socket.onmessage = ({data}) => {
    const m = JSON.parse(data);
    if (m.t === "hello") {
      signal("listen");
      signal("knock");
      repeat = setInterval(() => { if (!bridge) signal("knock"); }, 8000);
    }
    if (m.t !== "meet" || m.room !== room || m.from !== host || m.attempt !== attempt) return;
    queue = queue.then(() => negotiate(m)).catch(lost);
  };
  socket.onclose = () => { if (!link || link.readyState !== "open") lost(); };
  timeout = setTimeout(() => finish("No answer. Check that the host has started the call."), 65000);
};
async function negotiate(m) {
  if (m.kind === "decline") return finish("The host didn’t admit you.");
  if (m.kind === "ice") {
    const c = JSON.parse(m.body);
    if (bridge?.remoteDescription) await bridge.addIceCandidate(c);
    else if (pendingIce.length < 64) pendingIce.push(c);
  }
  if (m.kind !== "offer" || bridge || ended) return;
  bridge = new RTCPeerConnection({iceServers});
  bridge.onicecandidate = ({candidate}) => candidate && signal("ice", JSON.stringify(candidate));
  bridge.onconnectionstatechange = () => { if (bridge.connectionState === "failed") lost(); };
  bridge.ondatachannel = ({channel}) => {
    if (link || channel.label !== "huddle") return channel.close();
    link = channel;
    link.binaryType = "arraybuffer";
    link.onclose = lost;
    let queue = Promise.resolve();
    link.onmessage = ({data}) => {
      queue = queue.then(() => wire(data)).catch(() => statusText("A stream couldn’t connect. Check your network."));
    };
  };
  await bridge.setRemoteDescription({type:"offer", sdp:m.body});
  for (const c of pendingIce) await bridge.addIceCandidate(c);
  await bridge.setLocalDescription(await bridge.createAnswer());
  signal("answer", bridge.localDescription.sdp);
}

function tile(name, muted) {
  const box = document.createElement("figure");
  const video = document.createElement("video");
  video.autoplay = video.playsInline = true;
  video.muted = muted;
  const caption = document.createElement("figcaption");
  caption.textContent = name;
  box.append(video, caption);
  byId("stage").append(box);
  return { box, video, caption };
}
function play(el) { el.play().catch(() => { byId("sound").hidden = false; }); }
byId("sound").onclick = () => {
  byId("sound").hidden = true;
  document.querySelectorAll("video").forEach(play);
  if (player) play(player);
};
function silence() {
  if (!player) return;
  player.pause();
  URL.revokeObjectURL(player.src);
  player = null;
}
async function capture() {
  local = new MediaStream();
  const unavailable = [];
  for (const [key,kind] of [["mic","audio"],["cam","video"]]) {
    if (ended || !byId(key).checked) continue;
    try {
      const s = await navigator.mediaDevices.getUserMedia({[kind]:true});
      for (const t of s.getTracks()) {
        if (ended) t.stop();
        else local.addTrack(t);
      }
    } catch { unavailable.push(kind === "audio" ? "Microphone" : "Camera"); }
  }
  if (ended) return;
  statusText(unavailable.length ? unavailable.join(" and ") + " unavailable. You can still join." : "");
  selfVideo = tile("You", true);
  selfVideo.video.srcObject = local;
  update();
}
function update() {
  const muted = !local.getAudioTracks()[0]?.enabled;
  const camOff = !local.getVideoTracks()[0]?.enabled;
  byId("mute").disabled = !local.getAudioTracks().length;
  byId("camera").disabled = !local.getVideoTracks().length;
  byId("mute").textContent = muted ? "Unmute" : "Mute";
  byId("camera").textContent = camOff ? "Start video" : "Stop video";
  selfVideo.video.hidden = camOff;
  send({t:"state", muted, camOff, sending:true});
}
for (const [id,kind] of [["mute","audio"],["camera","video"]]) byId(id).onclick = () => {
  for (const track of local.getTracks()) if (track.kind === kind) track.enabled = !track.enabled;
  update();
};
byId("compose").onsubmit = event => {
  event.preventDefault();
  const input = event.target.querySelector("input");
  if (input.value.trim()) send({t:"line", text:input.value.trim()});
  input.value = "";
};

function add(p) {
  if (ended || peers.has(p.id)) return;
  const pc = new RTCPeerConnection({iceServers});
  const remote = { pc, name:p.name, polite:myId < p.id, videos:new Map(), ice:[], making:false };
  peers.set(p.id, remote);
  const signalPeer = data => send({t:"signal", to:p.id, data});
  pc.onicecandidate = ({candidate}) => candidate && signalPeer({candidate});
  pc.ontrack = ({track, streams}) => {
    const stream = streams[0] || new MediaStream([track]);
    if (remote.videos.has(stream.id)) return;
    const v = tile(p.name, false);
    remote.videos.set(stream.id, v);
    v.video.srcObject = stream;
    stream.oninactive = () => { v.box.remove(); remote.videos.delete(stream.id); };
    play(v.video);
  };
  pc.onnegotiationneeded = async () => {
    if (remote.polite && p.sending && !pc.remoteDescription) return;
    try {
      remote.making = true;
      await pc.setLocalDescription();
      signalPeer({description:pc.localDescription});
    } catch { statusText("Couldn’t start a stream."); }
    finally { remote.making = false; }
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") statusText("No direct connection. Try a different network.");
  };
  for (const t of local.getTracks()) pc.addTrack(t, local);
  for (const kind of ["video","audio"]) {
    if (!local.getTracks().some(t => t.kind === kind)) pc.addTransceiver(kind, {direction:"recvonly"});
  }
}
async function wire(data) {
  if (ended) return;
  if (typeof data !== "string") { if (mime && audio.length < 250) audio.push(data); return; }
  const m = JSON.parse(data);
  if (m.t === "welcome") {
    clearInterval(repeat);
    clearTimeout(timeout);
    socket.close();
    myId = m.you;
    statusText("Connecting devices…");
    await capture();
    if (ended) return;
    byId("lobby").hidden = true;
    byId("live").hidden = false;
    byId("leave").textContent = "Leave";
    m.peers.forEach(add);
  } else if (m.t === "peer-joined") add(m);
  else if (m.t === "peer-left") {
    const p = peers.get(m.id);
    p?.pc.close();
    p?.videos.forEach(v => v.box.remove());
    peers.delete(m.id);
  } else if (m.t === "peer-state") {
    const p = peers.get(m.id);
    p?.videos.forEach(v => { v.caption.textContent = p.name + (m.muted ? " · muted" : ""); });
  } else if (m.t === "signal") {
    const p = peers.get(m.from);
    if (!p) return;
    const {description, candidate} = m.data;
    if (description) {
      if (description.type === "offer" && (p.making || p.pc.signalingState !== "stable") && !p.polite) return;
      await p.pc.setRemoteDescription(description);
      if (description.type === "offer") {
        await p.pc.setLocalDescription();
        send({t:"signal", to:m.from, data:{description:p.pc.localDescription}});
      }
      for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c);
    } else if (candidate) {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(candidate);
      else if (p.ice.length < 64) p.ice.push(candidate);
    }
  } else if (m.t === "recording") byId("rec").hidden = !m.on;
  else if (m.t === "line") {
    const el = document.createElement("li");
    el.textContent = m.line.speaker + "   " + m.line.text;
    byId("lines").append(el);
    byId("lines").scrollTop = byId("lines").scrollHeight;
  } else if (m.t === "voice") {
    mime = m.mime === "audio/wav" ? "audio/wav" : "audio/mpeg";
    audio = [];
  } else if (m.t === "voice-end" && mime) {
    silence();
    player = new Audio(URL.createObjectURL(new Blob(audio, {type:mime})));
    player.onended = silence;
    play(player);
    mime = "";
    audio = [];
  } else if (m.t === "agent-hush") silence();
  else if (m.t === "ended") finish("The meeting ended.");
}
