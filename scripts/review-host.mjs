// A person's bounded, local review session. Private inputs, Google sign-in in memory, no device capture.
// Usage: node scripts/review-host.mjs <manifest.json> --run. See docs/grid-meetings.md.
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import { prepareReviewGrid } from "./review-grid.mjs";
import { ReviewError, httpError, issue, receipt, retryTransient } from "./review-recovery.mjs";

const [file, approval] = process.argv.slice(2);
if (!file || approval !== "--run") throw new ReviewError("Specify a review manifest and --run.");
let config;
try { config = JSON.parse(await readFile(file, "utf8")); }
catch { throw new ReviewError("Cannot read the private review manifest."); }
const { base, reviews } = config;
const local = /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(base);
const until = Date.parse(config.until);
if ((!local && base !== "https://foundation-chatserver.vercel.app") || !config.email ||
    (config.startedAt && !Number.isFinite(Date.parse(config.startedAt))) ||
    !(until > Date.now() && until <= Date.now() + 14 * 3600000) ||
    !Array.isArray(reviews) || !reviews.length || reviews.length > 6) throw new ReviewError("Check server, email, end time and review count.");
for (const r of reviews) {
  if (r.agents.length > 3 || !r.rounds?.length || r.rounds.length > 20 ||
      !r.rounds.every(t => typeof t.ask === "string" && t.ask.length < 1000 &&
        r.agents.some(s => t.ask.startsWith(s.name + ",")) && Number.isFinite(t.afterMinutes) && t.afterMinutes >= 0))
    throw new ReviewError("Use 1-3 seats and a bounded series of named prompts.");
}
let session;
let stopping = false;
const rooms = [];
async function api(path, body, token = session, mime) {
  const res = await fetch(base + path, {method: body ? "POST" : "GET", redirect:"error",
    signal: AbortSignal.timeout(30000),
    headers: { ...(token && {Authorization:"Bearer " + token}), ...(body && {"Content-Type":mime || "application/json"}) },
    body: mime ? body : body && JSON.stringify(body) });
  if (!res.ok) throw httpError(res.status);
  return res.json();
}

async function signIn() {
  if (local) return (await api("/auth/dev", {email: config.email, name:"Review owner",bearer:true})).session;
  const login = await api("/auth/app/begin",{});
  if (new URL(login.url).origin !== "https://accounts.google.com") throw new ReviewError("Unexpected provider");
  console.log("Sign in to Foundation to host these reviews. Check the app code", login.code, "\n" + login.url);
  for (let i = 0; i < 145; i++) {
    await wait(2000);
    const r = await api("/auth/app/poll",{},login.poll);
    if (r.status === "ok") return r.session;
    if (r.status === "error") break;
  }
  throw new ReviewError("Sign-in did not finish.");
}

const model = async data => {
  const res = await fetch("http://127.0.0.1:31442/turn", {method:"POST",redirect:"error",
    headers: {Origin:"http://localhost:31440","Content-Type":"application/json"},
    signal:AbortSignal.timeout(90000), body:JSON.stringify(data)});
  if (!res.ok) throw httpError(res.status);
  return res.json();
};
let queue = Promise.resolve();
function serial(task, label) {
  queue = queue.then(task).catch(e=>console.error(label, "stopped:",issue(e)));
}
async function untilReady(condition, active, ms=45000, optional=false) {
  const end = Date.now() + ms;
  while(active()) {
    const value = condition();
    if (value) return value;
    if (Date.now() >= end) {
      if (optional) return;
      break;
    }
    await wait(120);
  }
  throw new ReviewError("Stopped waiting for the live room.");
}
async function post(room, id, text, active, image) {
  const path = "/api/chat/channels/" + room.channel;
  const {channel:c} = await api(path);
  if (c.kind !== "private" || c.memberCount !== 1 || !c.me || c.archivedAt) throw new ReviewError("Review channel membership changed.");
  const files = [];
  if (image) {
    const mime = /\.png$/i.test(image) ? "image/png" : "image/jpeg";
    const bytes = await readFile(image);
    if (bytes.length > 4*1024*1024) throw new ReviewError("Review preview exceeds 4 MiB.");
    if (!active()) throw new ReviewError("Review stopped.");
    const uploaded = await api("/api/files?board=chat&name=" + encodeURIComponent(basename(image)),bytes,session,mime);
    files.push(uploaded.file.id);
  }
  if (!active()) throw new ReviewError("Review stopped.");
  const { message } = await api(path+"/messages", {request_id:id, text, files});
  if (!message?.id || message.channel!==room.channel || message.text!==text) throw new ReviewError("No ChatForm receipt.");
}

async function runRoom(spec) {
  const room = await prepareReviewGrid({base,session,spec});
  const { board, portal } = room;
  const label = "Review " + (reviews.indexOf(spec) + 1);
  const instance = randomUUID();
  const invites = room.agents.map(a=>({...a, invitation:randomUUID(),council:{seatId:a.seatId,place:a.place}}));
  const lines = [];
  const banner = (index, seat) => "Council draft " + (index + 1) + " · " + seat.name + " · " + seat.role;
  const started = config.startedAt ? Date.parse(config.startedAt) : Date.now();
  let socket, pending, peer, members = [], hostClosed = false, renew, retry, lastAsk = 0, generation = 0;
  const active = () => !hostClosed && !stopping && Date.now()<until && !existsSync(file+".stop");
  // A roster change is distinct from a transport handoff. A pending connection
  // must not be mistaken for a deliberate dismissal of an invited member.
  const hasSeat = seat => members.some(m =>
    m.invitation === seat.invitation && m.hostPeer === peer && m.council?.seatId === seat.seatId);
  let silent = false;
  const ready = seat => !silent && !pending && socket?.readyState === WebSocket.OPEN && hasSeat(seat);
  const send = data => {
    if (socket?.readyState !== WebSocket.OPEN) throw new ReviewError("Review room is reconnecting");
    socket.send(JSON.stringify(data));
  };
  const historyPath = "/api/grids/"+board+"/huddle-history";
  const live = async current => {
    const state = await retryTransient(()=>api("/api/huddles/"+portal+"?board="+board),current);
    return state.sessions[0]?.lines ?? [];
  };
  const receipts = await retryTransient(()=>api("/api/chat/channels/"+room.channel+"/messages?limit=200"),active);
  if (receipts.before) throw new ReviewError("Review receipts are incomplete.");
  const done = new Set(receipts.messages.map(m=>m.text?.split("\n")[0]));
  const history = (await retryTransient(()=>api(historyPath),active)).sessions.filter(s=>s.huddle_id===portal);
  const previous = await live(active);
  async function publish(round, seat, answer, saved, current) {
    if (!saved) {
      const kept = await retryTransient(()=>api(historyPath, {
        portal, peer, last:answer.id, request_id:answer.id,
      }),current);
      if (!kept?.id) throw new ReviewError("No timeline receipt.");
    }
    const id = board+"-review-"+round;
    const kind = answer.cardId?.startsWith("tbl_") ? "Grid table" : "Grid note";
    const text = banner(round,seat)+"\n"+answer.text+(answer.cardId ? "\n"+kind+" · "+answer.cardId : "");
    await retryTransient(()=>post(room,id,text,current),current);
    console.log(label, "round", round+1, "saved and posted");
  }
  async function respond(line, seat, current, round, claim) {
    const recent = lines.filter(l=>l.id!==line.id && l.speaker !== "Review prompt" && (l.source!=="agent" || l.replyTo)).slice(-5)
      .map(l=>l.speaker+": "+l.text.slice(0,240)).join("\n");
    const section = spec.brief.slice(0,760)+"\n"+spec.rows.slice(0,5).map(r=>r.join(" | ")).join("\n").slice(0,330);
    await untilReady(()=>ready(seat),current);
    const {text} = await retryTransient(()=>model({name:seat.name,role:seat.role,section,history:recent,request:line.text}),current);
    if (!text || !current()) return;
    const answerFor = l=>l.source==="agent" && l.speaker===seat.name && l.replyTo===line.id;
    let answer;
    for (let attempt=0; attempt<3; attempt++) {
      if (!attempt && claim) await claim.claim(line.id);
      await untilReady(()=>ready(seat),current);
      // The Rust server rejects a second replyTo even across a lease handoff.
      send({t:"council-answer",board,invitation:seat.invitation,council:seat.council,request_id:line.id,text});
      answer = await untilReady(()=>lines.find(answerFor),current,5000,true);
      if (answer) break;
      const latest = await live(current);
      answer = latest.find(answerFor);
      if (answer || !latest.some(l=>l.id===line.id)) break;
    }
    if (!answer) throw new ReviewError("No Council receipt.");
    if (claim) {
      await claim.answered(answer.id);
      await publish(round,seat,answer,false,current);
    }
  }
  async function scheduled(round, seat, ask, stamp) {
    const available = ()=>active() && stamp===generation;
    const claim = receipt(file,base,room,round);
    const prior = await claim.prior(ask,seat,history,previous);
    if (prior) return publish(round,seat,prior.line,prior.saved,available);
    await untilReady(()=>ready(seat),available);
    const owner = peer;
    const current = ()=>available() && owner===peer;
    const known = new Set([...lines,...previous].map(l=>l.id));
    const prompt = l=>l.peerId===owner && l.source==="typed" && l.speaker==="Review prompt" &&
      l.text===ask && !known.has(l.id);
    send({t:"line",text:ask,source:"typed"});
    const line = await untilReady(()=>lines.find(prompt),current,5000,true) ?? (await live(current)).find(prompt);
    if (!line) throw new ReviewError("No prompt receipt.");
    await respond(line,seat,current,round,claim);
  }
  function receive(packet) {
    if (packet.t === "agents") {
      members=packet.agents;
      for (const seat of invites) {
        if (hasSeat(seat)) confirmed.add(seat);
        else if (confirmed.has(seat)) dismissed.add(seat);
      }
    }
    if (packet.t === "agent-hush") generation++;
    if (packet.t !== "line" || lines.some(l=>l.id===packet.line.id)) return;
    const l=packet.line;
    lines.push(l);
    if (lines.length>120) lines.shift();
    if (!["typed","speech"].includes(l.source) || l.peerId===peer || l.speaker==="Review prompt") return;
    const normalized=l.text.trim().replace(/^hey |^@/i,"").toLowerCase();
    const seat=invites.find(a=>normalized.startsWith(a.name.toLowerCase()) && /^[^\p{L}\p{N}]/u.test(normalized.slice(a.name.length)));
    if (seat && Date.now()-lastAsk>1500) {
      lastAsk=Date.now();
      const owner=peer, stamp=generation;
      serial(()=>respond(l,seat,()=>active() && peer===owner && stamp===generation),label);
    }
  }
  // An interrupted predecessor can hold the aliases until its lease expires. Retry only
  // unconfirmed invitations, never re-add a seat a person removed from this review.
  const confirmed = new Set(), dismissed = new Set();
  let retrySeats;
  function inviteMissing(attempt=0) {
    const missing = invites.filter(a=>!confirmed.has(a) && !dismissed.has(a));
    if (!active() || !missing.length) return;
    if (!silent && !pending && socket?.readyState===WebSocket.OPEN) for (const a of missing) {
      send({t:"invite-council",board,council:a.council,request_id:a.invitation});
    }
    const delay = [2500,8000,20000,48000][attempt];
    if (delay) retrySeats=setTimeout(()=>inviteMissing(attempt+1),delay);
  }
  function reconnect() {
    clearTimeout(retry);
    if (active() && !pending) retry=setTimeout(connect,4000);
  }
  function connect() {
    if (!active() || pending) return;
    const link=base.replace(/^http/,"ws")+"/huddle/"+board+"/"+portal+"?send=1&review=1&instance="+instance;
    const ws=new WebSocket(link,{headers:{Authorization:"Bearer "+session},handshakeTimeout:20000,maxPayload:1024*1024});
    pending=ws;
    const handshake=setTimeout(()=>ws.terminate(),25000);
    // The shared server confirms each successful membership check and seat
    // renewal. An open TCP connection alone cannot prove the review is live.
    let lease, delay;
    function watchLease() {
      clearTimeout(lease);
      if (!Number.isInteger(delay) || delay<30000 || delay>50000) return;
      silent=false;
      lease=setTimeout(()=>{
        if (socket!==ws || !active()) return;
        silent=true;
        console.log(label,"missed seat renewal, reconnecting");
        connect();
      },delay);
    }
    ws.on("error",()=>{ /* close schedules a bounded retry */ });
    ws.on("close",code=>{
      clearTimeout(handshake);
      clearTimeout(lease);
      if (hostClosed || (socket!==ws && pending!==ws)) return;
      if (pending===ws) pending=undefined;
      if (socket===ws) socket=undefined;
      if ([4403,4404].includes(code)) {hostClosed=true;console.error(label,"access ended");return;}
      reconnect();
    });
    ws.on("message",raw=>{
      if (hostClosed || stopping) return ws.close();
      let m;
      try { m=JSON.parse(raw); } catch { return ws.terminate(); }
      if (m.t==="welcome" && pending===ws) {
        clearTimeout(handshake);
        pending=undefined;
        const fresh=peer!==m.you;
        const prior=socket;
        socket=ws;
        silent=false;
        delay=m.leaseAfterMs;
        watchLease();
        peer=m.you;
        members=[];
        prior?.close();
        clearTimeout(renew);
        clearTimeout(retry);
        const rotate=m.rotateAfterMs;
        renew=setTimeout(connect,Number.isInteger(rotate) && rotate>=10000 ? Math.min(235000,rotate) : 235000);
        if (fresh) {
          confirmed.clear();
          clearTimeout(retrySeats);
          inviteMissing();
        }
      } else if (socket===ws) {
        if (m.t==="lease") watchLease();
        else receive(m);
      }
    });
  }
  const timers=[];
  rooms.push(()=>{
    hostClosed=true;
    clearTimeout(renew);
    clearTimeout(retry);
    clearTimeout(retrySeats);
    timers.forEach(clearTimeout);
    pending?.terminate();
    if(socket?.readyState===WebSocket.OPEN) send({t:"leave"});
    socket?.close();
  });
  connect();
  await untilReady(()=>invites.every(ready),active,90000);
  console.log(label, "ready, seats",invites.length);
  const image=spec.files.find(p=>/\.(jpe?g|png)$/i.test(p));
  if (!done.has("Council workspace · "+spec.name)) await retryTransient(()=>post(room,board+"-brief","Council workspace · "+spec.name+"\nLocal model drafts for review. Verify every claim against the source material.\n"+spec.brief,active,image),active);
  if (spec.critique && !done.has("Off-call visual review · AI draft")) await retryTransient(()=>post(room,board+"-visual","Off-call visual review · AI draft\n"+spec.critique,active,
    spec.files.filter(p=>/\.(jpe?g|png)$/i.test(p))[1] ?? image),active);
  for (const [i,round] of spec.rounds.entries()) {
    const seat=invites.find(a=>round.ask.startsWith(a.name+","));
    const due = started + round.afterMinutes * 60000;
    if (done.has(banner(i,seat)) || due>=until) continue;
    timers.push(setTimeout(()=>{
      if (!active()) return;
      const stamp = generation;
      serial(()=>scheduled(i,seat,round.ask.trim(),stamp),label+" round "+(i+1));
    }, Math.max(0,due - Date.now())));
  }
}

try {
  if (!(await model({probe:true})).model) throw new ReviewError("Start the local Council first.");
  const caps=await api("/api/capabilities");
  if (!caps.gridHuddleCouncil || !caps.gridHuddleHistory) throw new ReviewError("This server does not support live Council work.");
  session=await signIn();
  const {user}=await api("/api/me");
  if (!session || user.email.toLowerCase()!==config.email.toLowerCase()) throw new ReviewError("Unexpected review account");
  for (const spec of reviews) await runRoom(spec);
  while (Date.now()<until && !existsSync(file+".stop")) await wait(2000);
} catch (err) {
  console.error("Review host stopped:", issue(err));
  process.exitCode=1;
} finally {
  stopping=true;
  for (const close of rooms) close();
  if (session) await api("/auth/logout",{}).catch(()=>{});
}
