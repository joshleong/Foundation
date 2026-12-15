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
const embedded = new URLSearchParams(location.search).get("embed") === "1";
const controls = document.querySelector(".pill");
let bridge, nextId = 0;
const pending = new Map();

// In a desktop card the parent owns the session. The frame only knows the four section calls.
if (embedded) {
  document.documentElement.classList.add("embedded");
  get("welcomeText").textContent = "Use your ChatForm account in Foundation.";
  status("Connecting to Foundation…");
  window.addEventListener("message", event => {
    if (parent === window || event.source !== parent || event.data?.type !== "foundation:section" || !event.ports[0]) return;
    if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(event.origin) &&
        !["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"].includes(event.origin)) return;
    if (bridge) {
      resetAccount();
      bridge.close();
      for (const done of pending.values()) done({status:503});
      polling = false;
    }
    bridge = event.ports[0];
    bridge.onmessage = ({ data }) => pending.get(data?.id)?.(data);
    void refresh();
  });
}

function throughDesktop(path, data) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const done = ({ status: code, body }) => {
      clearTimeout(timer);
      pending.delete(id);
      if (code === 200 && body) resolve(body);
      else reject(Object.assign(new Error(body?.error || "Foundation couldn’t reach the meeting."), { status: code }));
    };
    const timer = setTimeout(() => done({ status: 504 }), 9000);
    pending.set(id, done);
    bridge.postMessage({ id, path, data });
  });
}

async function api(path = "", data, keepalive = false) {
  if (embedded) return throughDesktop(path, data);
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

function portrait(person) {
  const face = document.createElement("span");
  face.className = "portrait";
  face.setAttribute("aria-hidden", "true");
  const parts = person.name.trim().split(/\s+/);
  face.textContent = (parts[0].slice(0,1) + (parts.length > 1 ? parts.at(-1).slice(0,1) : "")).toLocaleUpperCase();
  face.title = person.name;
  if (person.picture && /^https:\/\/lh3\.googleusercontent\.com\//.test(person.picture)) {
    const photo = new Image();
    photo.alt = "";
    photo.referrerPolicy = "no-referrer";
    photo.crossOrigin = "anonymous";
    photo.onerror = () => photo.remove();
    photo.src = person.picture;
    face.append(photo);
  }
  return face;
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
    li.append(portrait(line), who, at, words);
    return li;
  }));
  if (bottom) list.scrollTop = list.scrollHeight;
}

function bind(video, stream) {
  if (video.srcObject !== stream) video.srcObject = stream;
  const show = () => video.classList.toggle("ready", !!video.srcObject && video.videoWidth > 0 && video.readyState >= 2);
  video.onplaying = video.onresize = video.onemptied = show;
  show();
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
  figure.append(portrait(peer), video, caption);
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
  portal.querySelector(".portrait").replaceWith(portrait(peer));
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
    tile.figure.classList.toggle("muted", !mic);
    tile.video.hidden = !cam;
    tile.portal.querySelector("video").hidden = !cam;
    if (!tile.own) float(tile.portal, peer.portal);
  }
}
function present(state = "joined") {
  return {clientId, state, mic:pressed("mic"), cam:pressed("camera"), portal:position};
}
let rosterKey, elsewhere = false;
function checkSeat(peer) {
  if (peer) get("otherDevices").textContent = (peer.mic ? "Mic on" : "Mic muted") + (peer.cam ? " · Camera on" : " · Camera off");
  if (!!peer === elsewhere) return;
  elsewhere = !!peer;
  get("elsewhere").hidden = !elsewhere;
  if (elsewhere) {
    serial++;
    previewTrack?.stop();
    previewTrack = null;
    showPreview();
    set("camera", false);
    set("mic", false);
    menu();
    status("Leave in the other window before joining here.");
  } else status("Turn on your camera to preview. Nothing is shared until you join.");
  updateDeviceButtons();
}
function sync(data) {
  if (me && me.id !== data.me.id) resetAccount();
  if (!me || me.name !== data.me.name || me.picture !== data.me.picture) {
    get("previewFace").replaceChildren(portrait(data.me));
    get("previewName").textContent = data.me.name + " (you)";
    void listDevices();
  }
  me = data.me;
  signin.hidden = true;
  controls.hidden = get("preview").hidden = false;
  get("welcome").hidden = true;
  get("join").hidden = !!local;
  if (!local) checkSeat(data.peers.find(p => p.id === me.id && p.clientId !== clientId));
  const count = data.peers.length;
  const key = JSON.stringify(data.peers.map(p => [p.id, p.name, p.picture]));
  if (key !== rosterKey) {
    rosterKey = key;
    get("roster").replaceChildren(...data.peers.map(portrait));
    get("roster").setAttribute("aria-label", data.peers.map(p => p.name).join(", ") || "No participants");
  }
  get("count").classList.toggle("live", !!count);
  get("count").textContent = count ? "Live · " + count : "Open to the team";
  updateTranscript(data.lines);
  if (!local || !mesh) return;
  seats = data.peers;
  draw();
  mesh.sync(seats.filter(p => p.id !== me.id));
}

function resetAccount() {
  leave();
  checkSeat(null);
  me = null;
  draft = null;
  rosterKey = null;
  updateTranscript([]);
  get("count").textContent = get("text").value = "";
  get("roster").replaceChildren();
  get("roster").removeAttribute("aria-label");
  get("previewFace").replaceChildren();
  get("previewName").textContent = "";
  controls.hidden = get("preview").hidden = get("join").hidden = true;
  get("welcome").hidden = false;
  signin.hidden = embedded;
}

async function refresh() {
  if (polling || asking || (embedded && !bridge)) return;
  const current = serial;
  polling = true;
  try {
    const data = await (local ? api("/presence", present()) : api());
    if (serial !== current) return;
    if (!me || failedAt) status(local ? "Connected" : "Turn on your camera to preview. Nothing is shared until you join.");
    failedAt = 0;
    sync(data);
  } catch (e) {
    if (serial !== current) return;
    if ([401,403].includes(e.status)) {
      resetAccount();
      if (!embedded) clearInterval(pulse);
      status(e.status === 401 ? (embedded ? "Sign in to ChatForm in Foundation." : "") : e.message);
    } else if (e.status === 409) {
      leave();
      status(e.message);
    } else {
      failedAt ||= Date.now();
      status("Reconnecting to the section…");
      if (local && Date.now() - failedAt > 14000) { leave(); status("Connection lost. Join again when you’re back online."); }
    }
  } finally { polling = false; }
}

function stopCaptions() {
  get("consent").close();
  set("captions", false);
  const active = speech;
  speech = null;
  active?.abort();
}
function leave() {
  serial++;
  asking = false;
  menu();
  stopCaptions();
  previewTrack?.stop();
  previewTrack = null;
  showPreview();
  mesh?.close();
  mesh = null;
  if (local) {
    local.getTracks().forEach(t => t.stop());
    local = null;
    void api("/presence", present("leave"), true).catch(() => {});
  }
  seats = [];
  draw();
  acquiring.clear();
  for (const id of Object.keys(devices)) {
    set(id, false);
    get(id + "Error").textContent = "";
  }
  updateDeviceButtons();
  placement(null, false);
  dragging = null;
  get("join").disabled = elsewhere;
  get("join").hidden = !me;
  document.documentElement.classList.remove("reading");
  get("controls").hidden = get("compose").hidden = get("sound").hidden = true;
  get("follow").disabled = true;
  get("stage").classList.remove("joined");
  document.documentElement.classList.remove("in-call");
  document.querySelector(".lobby").hidden = false;
  status("You left the meeting.");
}
window.addEventListener("pagehide", leave);
window.addEventListener("pageshow", e => { if (e.persisted) void refresh(); });
get("leave").onclick = leave;
get("sound").onclick = () => {
  get("sound").hidden = true;
  for (const {video} of tiles.values()) video.play().catch(() => { get("sound").hidden = false; });
};

const devices = { mic:"audio", camera:"video" };
const deviceNames = { mic:"Microphone", camera:"Camera" };
const activeSelection = { mic:"", camera:"" };
const acquiring = new Map();
let previewTrack = null;
let deviceListRequest = 0;

function showPreview() {
  const preview = get("cameraPreview");
  preview.hidden = !previewTrack;
  preview.muted = true;
  bind(preview, previewTrack ? new MediaStream([previewTrack]) : null);
}
function activeTrack(id) {
  return local ? local.getTracks().find(t => t.kind === devices[id] && t.readyState === "live")
    : id === "camera" ? previewTrack : null;
}
function updateDeviceButtons() {
  get("join").disabled = elsewhere || asking || acquiring.size > 0;
  get("deviceSettings").disabled = elsewhere || asking;
  for (const id of Object.keys(devices)) {
    get(id).disabled = get(id + "Input").disabled = elsewhere || asking || acquiring.has(id);
    const state = get(id + "State");
    state.textContent = acquiring.has(id) ? "Connecting…" : !pressed(id) ? "Off"
      : !local ? (id === "camera" ? "Preview" : "On when you join") : "On";
    state.classList.toggle("on", !!activeTrack(id));
  }
}
async function listDevices() {
  const request = ++deviceListRequest;
  const current = serial;
  const available = await navigator.mediaDevices?.enumerateDevices?.().catch(() => null);
  if (current !== serial || request !== deviceListRequest) return;
  const hint = get("deviceHint");
  if (!available) {
    hint.hidden = false;
    hint.textContent = "Can’t list devices. Check camera and microphone access in your browser.";
    return;
  }
  hint.hidden = true;
  for (const [id, kind] of Object.entries(devices)) {
    const select = get(id + "Input");
    const selected = select.value;
    const label = deviceNames[id];
    const choices = available.filter(d => d.kind === kind + "input" && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications");
    const active = activeTrack(id);
    const defaultName = !selected && active?.label ? "Default · " + active.label : "Default " + label.toLowerCase();
    select.replaceChildren(new Option(defaultName, ""),
      ...choices.map((d, i) => new Option(d.label || label + " " + (i + 1), d.deviceId)));
    if (choices.some(d => d.deviceId === selected)) select.value = selected;
    if (!choices.some(d => d.label)) hint.hidden = false;
  }
  hint.textContent = !local ? "Device names appear after you allow access. Your mic starts only when you join."
    : "Device names appear after you allow access in your browser.";
}
navigator.mediaDevices?.addEventListener?.("devicechange", () => { if (me) void listDevices(); });
function deviceIssue(id, message) {
  const error = get(id + "Error");
  if (!message && error.textContent && get("status").textContent === error.textContent)
    status(local ? "Connected" : "Nothing is shared until you join.");
  error.textContent = message;
  if (message) status(message);
}
function lostDevice(id, track) {
  if (local?.getTracks().includes(track)) {
    local.removeTrack(track);
    void mesh?.refreshTracks();
    if (id === "mic") stopCaptions();
  } else if (previewTrack === track) {
    previewTrack = null;
    showPreview();
  } else return;
  set(id, false);
  deviceIssue(id, deviceNames[id] + " disconnected. Choose another in Device settings and turn it on.");
  updateDeviceButtons();
  void listDevices();
  draw();
  void refresh();
}
async function acquire(id) {
  if (acquiring.has(id)) return;
  const current = serial;
  acquiring.set(id, current);
  updateDeviceButtons();
  const kind = devices[id];
  const pick = get(id + "Input");
  const requested = pick.value;
  const old = activeTrack(id);
  const options = kind === "audio" ? {echoCancellation:true, noiseSuppression:true}
    : {width:{ideal:960}, height:{ideal:540}, frameRate:{ideal:24}};
  if (requested) options.deviceId = {exact:requested};
  try {
    const input = await navigator.mediaDevices.getUserMedia({ [kind]: options });
    if (current !== serial) { input.getTracks().forEach(t => t.stop()); return; }
    const track = input.getTracks()[0];
    track.onended = () => lostDevice(id, track);
    activeSelection[id] = requested;
    // Keep the existing input live until the replacement is ready.
    if (local) local.addTrack(track);
    if (old) {
      local?.removeTrack(old);
      old.stop();
    }
    deviceIssue(id, "");
    set(id, true);
    if (local) media({clientId}, local);
    else {
      // A camera-only stream, never attached to a peer connection before Join.
      previewTrack = track;
      showPreview();
      status("Your microphone and camera stay private until you join.");
    }
    void listDevices();
    await mesh?.refreshTracks();
  } catch (error) {
    if (current !== serial) return;
    const retained = !!activeTrack(id);
    set(id, retained);
    pick.value = retained ? activeSelection[id] : "";
    deviceIssue(id, deviceNames[id] + (retained ? " unchanged. The selected device is unavailable."
      : error.name === "NotAllowedError" ? " access blocked. Allow it in your browser, then try again."
      : error.name === "NotReadableError" ? " is busy. Close the other app or choose another device."
      : " unavailable. Choose another in Device settings and try again."));
    void listDevices();
  } finally {
    if (acquiring.get(id) === current) acquiring.delete(id);
    updateDeviceButtons();
  }
}
for (const id of Object.keys(devices)) {
  const input = get(id + "Input");
  input.onchange = async () => {
    if (!me || asking || elsewhere || acquiring.has(id)) return;
    if (!activeTrack(id)) { deviceIssue(id, ""); return; }
    await acquire(id);
    draw();
    if (local) void refresh();
  };
  get(id).onclick = async () => {
    if (!me || asking || elsewhere || acquiring.has(id)) return;
    deviceIssue(id, "");
    set(id,!pressed(id));
    if (!local && id === "mic") {
      updateDeviceButtons();
      status(pressed(id) ? "Your microphone will turn on when you join." : "You’ll join with your microphone off.");
      return;
    }
    if (pressed(id)) await acquire(id);
    else {
      const track = activeTrack(id);
      if (id === "mic") stopCaptions();
      track?.stop();
      if (local && track) {
        local.removeTrack(track);
        await mesh?.refreshTracks();
      } else if (!local) {
        previewTrack = null;
        showPreview();
        status("Camera off. You can turn it back on during the meeting.");
      }
    }
    updateDeviceButtons();
    draw();
    if (local) void refresh();
  };
}
get("join").onclick = async () => {
  if (!me || local || elsewhere || asking || acquiring.size) return;
  menu();
  asking = true;
  const current = ++serial;
  updateDeviceButtons();
  local = new MediaStream();
  status("Connecting…");
  try {
    if (previewTrack?.readyState === "live") local.addTrack(previewTrack);
    previewTrack = null;
    showPreview();
    for (const id of Object.keys(devices)) if (pressed(id) && local && !activeTrack(id)) await acquire(id);
    if (current !== serial) return;
    const data = await api("/presence", present());
    if (current !== serial) return;
    mesh = createMesh({
      room, me: data.me, clientId, stream:local,
      onTrack: media, onLost: peer => media(peer, null), onStatus: status,
      socketTicket: embedded ? () => throughDesktop("/ticket") : undefined,
    });
    get("controls").hidden = get("compose").hidden = false;
    document.querySelector(".lobby").hidden = true;
    get("stage").classList.add("joined");
    document.documentElement.classList.add("in-call");
    get("follow").disabled = false;
    status(pressed("mic") || pressed("camera") ? "Connected" : "Listening · mic and camera off");
    sync(data);
    const error = get("micError").textContent || get("cameraError").textContent;
    if (error) status(error);
  } catch (e) {
    if (current !== serial) return;
    leave();
    status(e.message);
  } finally { asking = false; updateDeviceButtons(); }
};

async function note(text, id) {
  if (!local || !text) return false;
  const current = serial;
  try {
    const data = await api("/notes",{text,request_id:id,clientId});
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
  get("consent").showModal();
};
get("cancelCaptions").onclick = () => get("consent").close();
get("startCaptions").onclick = () => {
  get("consent").close();
  if (!local || !pressed("mic") || speech) return;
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

const menus = { more:"actions", deviceSettings:"devicePanel" };
function menu(open) {
  for (const [button, panel] of Object.entries(menus)) {
    get(panel).hidden = open !== button;
    get(button).setAttribute("aria-expanded",String(open === button));
  }
  if (open === "deviceSettings") {
    void listDevices();
    get("closeDevices").focus({preventScroll:true});
  }
}
for (const [button, panel] of Object.entries(menus)) {
  get(button).onclick = () => menu(get(panel).hidden ? button : undefined);
}
get("closeDevices").onclick = () => { menu(); get("deviceSettings").focus(); };
const compact = matchMedia("(max-width: 800px)");
function closeTranscript() {
  document.documentElement.classList.remove("reading");
  if (embedded && compact.matches) get("more").focus();
}
get("backToCall").onclick = closeTranscript;
get("notesLink").onclick = event => {
  menu();
  if (embedded && compact.matches) {
    event.preventDefault();
    document.documentElement.classList.add("reading");
    const lines = get("lines");
    lines.scrollTop = lines.scrollHeight;
  }
  get("notes").focus();
};
get("copy").onclick = async () => {
  menu();
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname);
    status("Link copied · Form Industries / Meetings");
  } catch { status("Copy this page’s address to share the section."); }
};
let appHint;
get("openApp").onclick = () => {
  clearTimeout(appHint);
  get("openHint").hidden = false;
  appHint = setTimeout(() => { get("openHint").hidden = true; }, 5500);
};
get("follow").onclick = () => {
  placement(position ? null : {x:.5,y:.5}, !position);
  menu();
  void refresh();
};
window.addEventListener("pointermove", e => { if (following) positionAt(e); });
function dismissMenu(e) {
  if (!e.target.closest("#deviceSettings, #more, #devicePanel, #actions")) menu();
}
document.addEventListener("pointerdown", dismissMenu);
document.addEventListener("focusin", dismissMenu);
window.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (!get("devicePanel").hidden) { menu(); get("deviceSettings").focus(); }
  else if (!get("actions").hidden) { menu(); get("more").focus(); }
  else if (document.documentElement.classList.contains("reading")) closeTranscript();
  else if (dragging || position) { dragging = null; placement(null,false); }
});
window.addEventListener("resize", () => { float(get("portal"),position); draw(); });
pulse = setInterval(() => { if (local || !document.hidden) void refresh(); },3000);
void refresh();
