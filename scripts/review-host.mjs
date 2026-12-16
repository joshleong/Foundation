// A person's bounded, local review session. Private inputs, Google sign-in in memory, no device capture.
// Usage: node scripts/review-host.mjs <manifest.json> --run. See docs/grid-meetings.md.
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import { prepareReviewGrid } from "./review-grid.mjs";

const [file, approval] = process.argv.slice(2);
if (!file || approval !== "--run") throw Error("Specify a review manifest and --run.");
const config = JSON.parse(await readFile(file, "utf8"));
const { base, reviews } = config;
const local = /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base);
const until = Date.parse(config.until);
if ((!local && base !== "https://foundation-chatserver.vercel.app") || !config.email ||
    !(until > Date.now() && until <= Date.now() + 14 * 3600000) ||
    !Array.isArray(reviews) || !reviews.length || reviews.length > 6) throw Error("Check server, email, end time and review count.");
for (const r of reviews) {
  if (r.agents.length > 3 || !r.rounds?.length || r.rounds.length > 20 ||
      !r.rounds.every(t => typeof t.ask === "string" && t.ask.length < 1000 &&
        r.agents.some(s => t.ask.startsWith(s.name + ",")) && Number.isFinite(t.afterMinutes) && t.afterMinutes >= 0))
    throw Error("Use 1-3 seats and a bounded series of named prompts.");
}
let session;
let stopping = false;
const rooms = [];
async function api(path, body, token = session, mime) {
  const res = await fetch(base + path, {method: body ? "POST" : "GET", redirect:"error",
    signal: AbortSignal.timeout(30000),
    headers: { ...(token && {Authorization:"Bearer " + token}), ...(body && {"Content-Type":mime || "application/json"}) },
    body: mime ? body : body && JSON.stringify(body) });
  if (!res.ok) throw Error(path.split("?")[0] + " HTTP " + res.status);
  return res.json();
}

async function signIn() {
  if (local) return (await api("/auth/dev", {email: config.email, name:"Review owner",bearer:true})).session;
  const login = await api("/auth/app/begin",{});
  if (new URL(login.url).origin !== "https://accounts.google.com") throw Error("Unexpected provider");
  console.log("Sign in to Foundation to host these reviews. Check the app code", login.code, "\n" + login.url);
  for (let i = 0; i < 145; i++) {
    await wait(2000);
    const r = await api("/auth/app/poll",{},login.poll);
    if (r.status === "ok") return r.session;
    if (r.status === "error") break;
  }
  throw Error("Sign-in did not finish.");
}

const model = async data => {
  const res = await fetch("http://127.0.0.1:31442/turn", {method:"POST",redirect:"error",
    headers: {Origin:"http://localhost:31440","Content-Type":"application/json"},
    signal:AbortSignal.timeout(90000), body:JSON.stringify(data)});
  if (!res.ok) throw Error("Local Council HTTP " + res.status);
  return res.json();
};
let queue = Promise.resolve();
const serial = task => {
  const next = queue.then(task);
  queue = next.catch(e => console.error("Review task stopped:",e.message));
  return next;
};
async function untilReady(condition, ms=15000) {
  const end = Date.now() + ms;
  while(!condition()) {
    if (Date.now() > end || stopping) throw Error("Timed out waiting for the live room.");
    await wait(120);
  }
}
async function post(room, id, text, image) {
  const path = "/api/chat/channels/" + room.channel;
  const {channel:c} = await api(path);
  if (c.kind !== "private" || c.memberCount !== 1 || !c.me || c.archivedAt) throw Error("Review channel membership changed.");
  const files = [];
  if (image) {
    const mime = /\.png$/i.test(image) ? "image/png" : "image/jpeg";
    const bytes = await readFile(image);
    if (bytes.length > 4*1024*1024) throw Error("Review preview exceeds 4 MiB.");
    const uploaded = await api("/api/files?board=chat&name=" + encodeURIComponent(basename(image)),bytes,session,mime);
    files.push(uploaded.file.id);
  }
  const { message } = await api(path+"/messages", {request_id:id, text, files});
  if (!message?.id) throw Error("No ChatForm receipt.");
}

async function runRoom(spec) {
  const room = await prepareReviewGrid({base,session,spec});
  const { board, portal } = room;
  // A restart may reopen the seats, but never rerun a completed round.
  const receipts = await api("/api/chat/channels/" + room.channel + "/messages?limit=100");
  const done = new Set((receipts.messages || []).map(m=>m.text?.split("\n")[0]));
  const instance = randomUUID();
  const invites = room.agents.map(a=>({...a, invitation:randomUUID(),council:{seatId:a.seatId,place:a.place}}));
  const lines = [];
  const banner = (index, seat) => "Council draft " + (index + 1) + " · " + seat.name + " · " + seat.role;
  const started = config.startedAt ? Date.parse(config.startedAt) : Date.now();
  const generated = new Map();
  let socket, peer, members = [], hostClosed = false, renew, retry, lastAsk = 0, stoppedAt = 0;
  const send = data => {
    if (!socket || socket.readyState !== WebSocket.OPEN) throw Error("Review room is reconnecting");
    socket.send(JSON.stringify(data));
  };
  const save = async last => {
    const kept=await api("/api/grids/"+board+"/huddle-history", {portal,peer,last,request_id:last});
    console.log(board, "saved review", kept.id);
    return kept.id;
  };
  async function respond(line, seat, round) {
    if (hostClosed || stopping || line.at<=stoppedAt || !members.some(m=>m.invitation === seat.invitation)) return;
    const history = lines.filter(l=>l.id!==line.id && l.speaker !== "Review prompt" && (l.source!=="agent" || l.replyTo)).slice(-5)
      .map(l=>l.speaker+": "+l.text.slice(0,240)).join("\n");
    const section = spec.brief.slice(0,760)+"\n"+spec.rows.slice(0,5).map(r=>r.join(" | ")).join("\n").slice(0,330);
    const began = Date.now();
    const {text} = await model({name:seat.name, role:seat.role, section, history, request:line.text});
    if (!text || hostClosed || stopping || stoppedAt>=began || Date.now()>=until) return;
    send({t:"council-answer",board,invitation:seat.invitation,council:seat.council,request_id:line.id,text});
    await untilReady(()=>lines.some(l=>l.replyTo===line.id));
    const answer = lines.find(l=>l.replyTo===line.id);
    console.log(board, seat.name,"answered", answer.id, answer.cardId || "in call");
    if (round !== undefined) {
      await save(answer.id);
      const id = board+"-review-"+round;
      await post(room,id,banner(round,seat)+"\n"+answer.text+
        (answer.cardId ? "\nGrid note · "+answer.cardId : ""));
      console.log(board, "ChatForm receipt", id);
    }
  }
  function receive(packet) {
    if (packet.t === "agents") members=packet.agents;
    if (packet.t === "agent-hush") stoppedAt=Date.now();
    if (packet.t !== "line" || lines.some(l=>l.id===packet.line.id)) return;
    const l=packet.line;
    lines.push(l);
    if (lines.length>120) lines.shift();
    if (!["typed","speech"].includes(l.source)) return;
    const normalized=l.text.trim().replace(/^hey |^@/i,"").toLowerCase();
    const seat=invites.find(a=>normalized.startsWith(a.name.toLowerCase()) && /^[^\p{L}\p{N}]/u.test(normalized.slice(a.name.length)));
    if (!seat) return;
    if (l.peerId === peer) {
      const round=generated.get(l.text);
      if (round===undefined) return;
      generated.delete(l.text);
      void serial(()=>respond(l,seat,round));
    } else if (Date.now()-lastAsk>1500) {
      lastAsk=Date.now();
      void serial(()=>respond(l,seat));
    }
  }
  function reconnect() {
    clearTimeout(retry);
    if (!hostClosed && !stopping && Date.now()<until) retry=setTimeout(connect,4000);
  }
  function connect() {
    if (hostClosed || stopping || Date.now()>=until) return;
    const link=base.replace(/^http/,"ws")+"/huddle/"+board+"/"+portal+"?send=1&review=1&instance="+instance;
    const ws=new WebSocket(link,{headers:{Authorization:"Bearer "+session},handshakeTimeout:20000,maxPayload:1024*1024});
    let ready=false;
    ws.on("error",()=>{ /* close schedules a bounded retry */ });
    ws.on("close",code=>{
      if (hostClosed || (ready && socket!==ws)) return;
      if ([4403,4404].includes(code)) {hostClosed=true;console.error(board,"access ended");return;}
      if (socket===ws) socket=undefined;
      reconnect();
    });
    ws.on("message",raw=>{
      if (hostClosed || stopping) return ws.close();
      const m=JSON.parse(raw);
      if (m.t==="welcome") {
        const fresh=peer!==m.you;
        ready=true;
        const prior=socket;
        socket=ws;
        peer=m.you;
        prior?.close();
        clearTimeout(renew);
        clearTimeout(retry);
        renew=setTimeout(connect,Math.min(235000,m.rotateAfterMs || 235000));
        if (fresh) for (const a of invites) send({t:"invite-council",board,council:a.council,request_id:a.invitation});
      } else if (socket===ws) receive(m);
    });
  }
  const timers=[];
  rooms.push(()=>{
    hostClosed=true;
    clearTimeout(renew);
    clearTimeout(retry);
    timers.forEach(clearTimeout);
    if(socket?.readyState===WebSocket.OPEN) send({t:"leave"});
    socket?.close();
  });
  connect();
  await untilReady(()=>invites.every(a=>members.some(s=>s.invitation===a.invitation)),45000);
  console.log("Ready",board,portal,"seats",members.length,"channel",room.channel);
  const image=spec.files.find(p=>/\.(jpe?g|png)$/i.test(p));
  if (!done.has("Council workspace · "+spec.name)) await post(room,board+"-brief","Council workspace · "+spec.name+"\nLocal model drafts for review. Verify every claim against the source material.\n"+spec.brief,image);
  if (spec.critique && !done.has("Off-call visual review · AI draft")) await post(room,board+"-visual","Off-call visual review · AI draft\n"+spec.critique,
    spec.files.filter(p=>/\.(jpe?g|png)$/i.test(p))[1] ?? image);
  for (const [i,round] of spec.rounds.entries()) {
    const seat=invites.find(a=>round.ask.startsWith(a.name+","));
    if (done.has(banner(i,seat))) continue;
    timers.push(setTimeout(()=>{
      if (hostClosed || stopping || Date.now()>=until) return;
      try {
        generated.set(round.ask,i);
        send({t:"line",text:round.ask,source:"typed"});
        console.log(board,"review prompt",i);
      } catch (err) {console.error(board,err.message);}
    }, Math.max(0,started + round.afterMinutes*60000 - Date.now())));
  }
}

try {
  if (!(await model({probe:true})).model) throw Error("Start the local Council first.");
  const caps=await api("/api/capabilities");
  if (!caps.gridHuddleCouncil || !caps.gridHuddleHistory) throw Error("This server does not support live Council work.");
  session=await signIn();
  const {user}=await api("/api/me");
  if (!session || user.email.toLowerCase()!==config.email.toLowerCase()) throw Error("Unexpected review account");
  for (const spec of reviews) await runRoom(spec);
  while (Date.now()<until && !existsSync(file+".stop")) await wait(2000);
} finally {
  stopping=true;
  for (const close of rooms) close();
  if (session) await api("/auth/logout",{}).catch(()=>{});
}
