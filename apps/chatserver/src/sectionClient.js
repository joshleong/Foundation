// The Form Industries section is shared by signed-in team members on ChatForm.
// Presence and notes are server-authorized. Video and audio go directly between browsers.
import { createMesh } from "./peer.js";

const room = "50c55b41-fe24-4c38-a771-98170018857d";
const address = "/api/sections/" + room;
const get = id => document.getElementById(id);
const status = text => { get("status").textContent = text; };
const pressed = id => get(id).getAttribute("aria-pressed") === "true";
const set = (id, active) => get(id).setAttribute("aria-pressed", String(active));
const clientId = crypto.randomUUID();
const tiles = new Map();
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
let me, mesh, local, speech, pulse, asking = false, serial = 0, lastLine, seats = [], position = null;
let dragging, following = false, polling = false, failedAt = 0;
const recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const signin = get("signin");
signin.hidden = true;

async function api(path = "", data, keepalive = false) {
  const response = await fetch(address + path, {
    method: data ? "POST" : "GET", credentials:"same-origin", cache:"no-store", keepalive,
    ...(data && {headers: {"content-type":"application/json"}, body: JSON.stringify(data)}),
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || "The section could not be reached.");
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function updateTranscript(lines) {
  const key = lines.at(-1)?.id;
  if (lastLine === key) return;
  lastLine = key;
  const list = get("lines");
  const bottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  list.replaceChildren(...lines.map(line => {
    const li = document.createElement("li");
    const who = document.createElement("b");
    const at = document.createElement("time");
    const words = document.createElement("p");
    who.textContent = line.name;
    at.textContent = time.format(line.at);
    at.dateTime = new Date(line.at).toISOString();
    words.textContent = line.text;
    li.append(who, at, words);
    return li;
  }));
  if (bottom) list.scrollTop = list.scrollHeight;
}

function bind(video, stream) {
  if (video.srcObject !== stream) video.srcObject = stream;
  if (stream) video.play().catch(() => { if (!video.muted && video.isConnected) get("sound").hidden = false; });
}

function float(el, point) {
  el.hidden = !point;
  if (!point) return;
  const halfWidth = el.offsetWidth / 2, halfHeight = el.offsetHeight / 2;
  el.style.left = Math.min(innerWidth - halfWidth, Math.max(halfWidth, innerWidth * point.x)) + "px";
  el.style.top = Math.min(innerHeight - halfHeight, Math.max(halfHeight, innerHeight * point.y)) + "px";
}
function positionAt(e) {
  position = { x: e.clientX / innerWidth, y: e.clientY / innerHeight };
  float(get("portal"), position);
}
function placement(point, follow) {
  position = point;
  following = follow;
  float(get("portal"), point);
  set("follow", follow);
  get("follow").textContent = follow || point ? "Return to room" : "Follow my cursor";
}
function drag(handle) {
  handle.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    dragging = { id: e.pointerId, start: position, x:e.clientX, y:e.clientY };
  };
  handle.onpointermove = e => {
    if (dragging?.id !== e.pointerId || Math.hypot(e.clientX-dragging.x,e.clientY-dragging.y) < 5) return;
    dragging.moved = true;
    positionAt(e);
  };
  handle.onpointerup = e => {
    if (dragging?.id !== e.pointerId) return;
    const b = get("stage").getBoundingClientRect();
    const inside = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
    if (dragging.moved) placement(inside ? null : position, false);
    dragging = null;
    void refresh();
  };
  handle.onpointercancel = () => { if (dragging) placement(dragging.start, false); dragging = null; };
}
function addTile(peer) {
  const own = peer.id === me.id;
  const figure = document.createElement("figure");
  const video = document.createElement("video");
  video.playsInline = video.autoplay = true;
  video.muted = own;
  const caption = document.createElement("figcaption");
  figure.append(video, caption);
  const portal = own ? get("portal") : get("portal").cloneNode(true);
  if (own) {
    figure.classList.add("self");
    portal.classList.add("self");
    const handle = document.createElement("button");
    handle.dataset.move = "";
    handle.textContent = "Drag to grid";
    handle.setAttribute("aria-label", "Drag my video to the grid");
    drag(handle);
    handle.onclick = e => { if (!e.detail) placement(position ? null : {x:.25,y:.25},false); };
    figure.append(handle);
  } else {
    portal.removeAttribute("id");
    portal.classList.remove("self");
    portal.hidden = true;
    document.body.append(portal);
  }
  portal.querySelector("figcaption").textContent = peer.name;
  get("stage").append(figure);
  const tile = {figure, video, caption, portal, own};
  tiles.set(peer.clientId, tile);
  if (own) media(peer, local);
  return tile;
}
function media(peer, stream) {
  const tile = tiles.get(peer.clientId);
  if (!tile) return;
  bind(tile.video, stream);
  const mirror = tile.portal.querySelector("video");
  mirror.muted = true;
  bind(mirror, stream);
}
function removeTile(tile) {
  tile.figure.remove();
  tile.video.srcObject = null;
  tile.portal.querySelector("video").srcObject = null;
  if (!tile.own) tile.portal.remove();
  tile.portal.hidden = true;
}
function draw() {
  for (const [id, tile] of tiles) if (!seats.some(p => p.clientId === id)) {
    removeTile(tile);
    tiles.delete(id);
  }
  get("stage").dataset.count = String(seats.length);
  for (const peer of seats) {
    const tile = tiles.get(peer.clientId) ?? addTile(peer);
    const cam = tile.own ? pressed("camera") : peer.cam;
    const mic = tile.own ? pressed("mic") : peer.mic;
    tile.caption.textContent = peer.name + (tile.own ? " (you)" : "") + (mic ? "" : " · Muted");
    tile.figure.classList.toggle("off", !cam);
    tile.video.hidden = !cam;
    tile.portal.querySelector("video").hidden = !cam;
    if (!tile.own) float(tile.portal, peer.portal);
  }
}
function present(state = "joined") {
  return {clientId, state, mic:pressed("mic"), cam:pressed("camera"), portal:position};
}
function sync(data) {
  me = data.me;
  signin.hidden = true;
  get("join").hidden = !!local;
  const count = data.peers.length;
  get("count").textContent = count ? "Live · " + count : "Open to the team";
  updateTranscript(data.lines);
  if (!local || !mesh) return;
  seats = data.peers;
  draw();
  mesh.sync(seats.filter(p => p.id !== me.id));
}

async function refresh() {
  if (polling || asking) return;
  const current = serial;
  polling = true;
  try {
    const data = await (local ? api("/presence", present()) : api());
    if (serial !== current) return;
    if (!me || failedAt) status(local ? "Connected" : "Joining as " + data.me.name);
    failedAt = 0;
    sync(data);
  } catch (e) {
    if (serial !== current) return;
    if ([401,403,409].includes(e.status)) {
      if (local) leave();
      me = null;
      updateTranscript([]);
      get("count").textContent = "";
      get("join").hidden = true;
      signin.hidden = false;
      clearInterval(pulse);
      status(e.status === 401 ? "Use your Form Industries account." : e.message);
    } else {
      failedAt ||= Date.now();
      status("Reconnecting to the section…");
      if (local && Date.now() - failedAt > 14000) { leave(); status("Connection lost. Join again when you’re back online."); }
    }
  } finally { polling = false; }
}

function stopCaptions() {
  set("captions", false);
  const active = speech;
  speech = null;
  active?.abort();
}
function leave() {
  serial++;
  asking = false;
  stopCaptions();
  mesh?.close();
  mesh = null;
  if (local) {
    local.getTracks().forEach(t => t.stop());
    local = null;
    void api("/presence", present("leave"), true).catch(() => {});
  }
  seats = [];
  draw();
  placement(null, false);
  dragging = null;
  get("join").disabled = false;
  get("join").hidden = !me;
  get("controls").hidden = get("compose").hidden = get("sound").hidden = true;
  get("follow").disabled = true;
  get("stage").classList.remove("joined");
  document.querySelector(".lobby").hidden = false;
  status("You left the meeting.");
}
window.addEventListener("pagehide", leave);
get("leave").onclick = leave;
get("sound").onclick = () => {
  get("sound").hidden = true;
  for (const {video} of tiles.values()) video.play().catch(() => { get("sound").hidden = false; });
};

const devices = { mic:"audio", camera:"video" };
async function acquire(id, stream) {
  const kind = devices[id];
  try {
    const input = await navigator.mediaDevices.getUserMedia({
      [kind]: kind === "audio" ? {echoCancellation:true, noiseSuppression:true} : {width:{ideal:640},height:{ideal:480},frameRate:{ideal:24}},
    });
    if (stream !== local) { input.getTracks().forEach(t => t.stop()); return; }
    stream.getTracks().filter(t => t.readyState === "ended").forEach(t => stream.removeTrack(t));
    const track = input.getTracks()[0];
    stream.addTrack(track);
    track.onended = () => {
      if (stream !== local) return;
      set(id,false);
      if (id === "mic") stopCaptions();
      draw();
      void refresh();
    };
    await mesh?.refreshTracks();
  } catch {
    set(id, false);
    status((id === "mic" ? "Microphone" : "Camera") + " unavailable. Check device access.");
  }
}
for (const [id, kind] of Object.entries(devices)) {
  get(id).onclick = async () => {
    if (asking) return;
    set(id,!pressed(id));
    if (!local) return;
    if (id === "mic" && !pressed(id)) stopCaptions();
    const track = local.getTracks().find(t => t.kind === kind && t.readyState === "live");
    if (track) track.enabled = pressed(id);
    else if (pressed(id)) {
      get(id).disabled = true;
      await acquire(id,local);
      get(id).disabled = false;
    }
    draw();
    void refresh();
  };
}
get("join").onclick = async () => {
  if (!me || local || asking) return;
  asking = true;
  const current = ++serial;
  get("join").disabled = true;
  local = new MediaStream();
  status("Connecting…");
  try {
    for (const id of Object.keys(devices)) if (pressed(id) && local) await acquire(id, local);
    if (current !== serial) return;
    const data = await api("/presence", present());
    if (current !== serial) return;
    mesh = createMesh({
      room, me: data.me, clientId, stream:local,
      onTrack: media, onLost: peer => media(peer, null), onStatus: status,
    });
    get("controls").hidden = get("compose").hidden = false;
    document.querySelector(".lobby").hidden = true;
    get("stage").classList.add("joined");
    get("follow").disabled = false;
    status(pressed("mic") || pressed("camera") ? "Connected" : "Listening · mic and camera off");
    sync(data);
  } catch (e) {
    leave();
    status(e.message);
  } finally { asking = false; }
};

async function note(text, id) {
  if (!local || !text) return false;
  const current = serial;
  try {
    const data = await api("/notes",{text,request_id:id});
    if (current === serial) updateTranscript(data.lines);
    return true;
  } catch {
    status("Couldn’t save this note. Check the connection.");
    return false;
  }
}
let draft;
get("compose").onsubmit = async e => {
  e.preventDefault();
  const input = get("text"), value = input.value.trim();
  if (!value || input.disabled) return;
  if (draft?.text !== value) draft = {text:value,id:crypto.randomUUID()};
  input.disabled = true;
  if (await note(value,draft.id)) { input.value = ""; draft = null; }
  input.disabled = false;
  input.focus();
};
get("captions").onclick = () => {
  if (speech) return stopCaptions();
  if (!pressed("mic")) return status("Turn your mic on first.");
  if (!recognition) return status("This browser can’t transcribe. You can type a note.");
  if (!confirm("Share your speech with your browser’s transcription service? Your finished lines will be saved for this team.")) return;
  const listener = speech = new recognition();
  listener.continuous = true;
  listener.lang = "en-US";
  listener.onresult = e => {
    if (listener !== speech || !pressed("mic")) return;
    for (let i=e.resultIndex; i<e.results.length; i++) if (e.results[i].isFinal) {
      void note(e.results[i][0].transcript.trim().slice(0,2000),crypto.randomUUID());
    }
  };
  listener.onerror = () => { if (listener === speech) status("Transcription stopped. You can type a note."); };
  listener.onend = () => { if (listener === speech) { speech = null; set("captions",false); } };
  set("captions",true);
  try { listener.start(); } catch { stopCaptions(); }
};

function menu(open) {
  get("actions").hidden = !open;
  get("more").setAttribute("aria-expanded",String(open));
}
get("more").onclick = () => menu(get("actions").hidden);
get("notesLink").onclick = () => { menu(false); get("notes").focus(); };
get("copy").onclick = async () => {
  menu(false);
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname);
    status("Link copied · Form Industries / Meetings");
  } catch { status("Copy this page’s address to share the section."); }
};
get("follow").onclick = () => {
  placement(position ? null : {x:.5,y:.5}, !position);
  menu(false);
  void refresh();
};
window.addEventListener("pointermove", e => { if (following) positionAt(e); });
window.addEventListener("pointerdown", e => { if (!e.target.closest(".pill, #actions")) menu(false); });
window.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (!get("actions").hidden) { menu(false); get("more").focus(); }
  else if (dragging || position) { dragging = null; placement(null,false); }
});
window.addEventListener("resize", () => { float(get("portal"),position); draw(); });
pulse = setInterval(() => { if (local || !document.hidden) void refresh(); },3000);
void refresh();
