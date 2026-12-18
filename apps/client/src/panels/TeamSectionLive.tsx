import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CHAT_SERVER, chatApi, chatBearer } from "../chat/server";
import { FORM_CHAT_SERVER } from "../chat/serverLogic";
import { getChat, subscribeChat } from "../chat/model";
import { ChatSignIn } from "../chat/ChatServer";
import { FLOWFORM } from "../backend/line";
import { ApiError } from "../backend/errors";
import { openExternal } from "../utils/media";
import { camera, onCamera } from "../state/camera";
import { getState, requestSnap } from "../state/store";
import { activeBoard } from "../sync/board";
import { goGrid } from "../lib/place";
import { goToPlace } from "../lib/goPlace";
import { joinedRoom } from "../lib/huddle";
import { toast } from "../state/ui";
import { grids, openGrid } from "../lib/grids";
import { listenTeamLink } from "../shell/teamLink";
import { MeetingGlyph } from "./MeetingGlyph";
import { DesktopDownload } from "./MeetingLobby";
import { openTeamSection, sectionPath, sectionRequest, teamPicture, teamRoute, teamStatus, type Person, type SectionSnapshot } from "./teamSection";
import type { Invitation, InvitationProfile } from "./MeetingReceipt";
import "./teamSection.css";

// Never direct a credential to the URL of an imported invitation.
const onTeamServer = !FLOWFORM && CHAT_SERVER === FORM_CHAT_SERVER.origin;
const roomUrl = FORM_CHAT_SERVER.origin + teamRoute;
const clock = new Intl.DateTimeFormat(undefined, { hour:"numeric", minute:"2-digit" });
const teamAccount = () => onTeamServer ? getChat().account?.id : undefined;
// ChatForm hydrates its account on launch. If another tab replaces its
// token, keep even late profile results out of this window until reloaded.
const sessions = new Set<() => void>();
let sessionChanged = false;
function listenSession(fn: () => void) {
  sessions.add(fn);
  return () => { sessions.delete(fn); };
}
const useSessionChanged = () => useSyncExternalStore(listenSession, () => sessionChanged);
function useAccount() {
  const account = useSyncExternalStore(subscribeChat, teamAccount);
  return useSessionChanged() ? undefined : account;
}

export function useTeamProfiles(guests?: { email: string }[]) {
  const account = useAccount();
  const emails = guests?.map(g => g.email.trim().toLowerCase()).filter(e => /^[^@]+@formindustries\.co$/.test(e)).slice(0,40).join(",") ?? "";
  const [found, setFound] = useState<{account:string; emails:string; matches:InvitationProfile[]}>();
  useEffect(() => {
    if (!account || !emails) return;
    const controller = new AbortController();
    const team = emails.split(",");
    void chatApi<(Person & {id:string; index:number})[]>(sectionPath + "/profiles", {
      method:"POST", json:team, signal:controller.signal,
    }).then(rows => {
      const matches = rows.flatMap(row => team[row.index] ? [{...row,picture:teamPicture(row.picture),email:team[row.index]}] : []);
      if (!controller.signal.aborted) setFound({account,emails,matches});
    }).catch(() => {});
    return () => controller.abort();
  }, [account, emails]);
  return found && found.account === account && found.emails === emails ? found.matches : [];
}

// One poll for the visible room and its transcript. Never store this feed in the
// shared document, the Grid timeline, the browser cache or a different account.
type View = { snapshot?: SectionSnapshot; problem?: string; clientId?: string };
let view: View = {};
const listeners = new Set<() => void>();
function show(next: View) {
  view = next;
  for (const notify of listeners) notify();
}
function listen(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) window.dispatchEvent(new Event("foundation:team-visible"));
  return () => { listeners.delete(notify); };
}
const current = () => view;
function useSharedFeed(account?: string) {
  useEffect(() => {
    show({});
    if (!account) return;
    let stopped = false, pending = false, last = 0, timer = 0;
    const read = async () => {
      if (stopped || pending) return;
      // A newly visible card can read between ticks. Count the next three seconds
      // from that read so the cooldown cannot skip an entire polling cycle.
      window.clearTimeout(timer);
      try {
        if (!listeners.size || document.hidden || view.clientId || !navigator.onLine) return;
        pending = true;
        const snapshot = await chatApi<SectionSnapshot>(sectionPath, { cache:"no-store", signal:AbortSignal.timeout(7500) });
        if (!stopped && !view.clientId && snapshot.me.id === account) show({snapshot, clientId:view.clientId});
      } catch (e) {
        if (!stopped) show({problem:e instanceof ApiError && [401,403].includes(e.status) ?
          "Use a Form Industries account" : "Reconnecting…"});
      } finally {
        if (pending) last = Date.now();
        pending = false;
        if (!stopped) timer = window.setTimeout(read, 3000);
      }
    };
    const visible = () => {
      if (!document.hidden && Date.now() - last >= 2200) void read();
    };
    void read();
    window.addEventListener("foundation:team-visible", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("foundation:team-visible", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [account]);
}

function Photo({person}:{person:Person}) {
  const src = teamPicture(person.picture);
  return <span className="team-photo" aria-hidden>{person.name.split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase()}
    {src && <img alt="" src={src} referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }}/>}
  </span>;
}

function TeamTranscript({snapshot}:{snapshot:SectionSnapshot}) {
  const feed = useRef<HTMLOListElement>(null);
  const follow = useRef(true);
  useLayoutEffect(() => {
    const el = feed.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  },[snapshot.lines.at(-1)?.id]);
  return <section className="team-log" aria-label="Team transcript">
    <header><MeetingGlyph name="transcript" /><strong>Team transcript</strong>
      <span>{snapshot.peers.length ? "Live" : "Meetings"}</span>
    </header>
    {snapshot.lines.length ? <ol ref={feed} className="wheel-own" onScroll={e => {
      const el = e.currentTarget;
      follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 50;
    }}>
      {snapshot.lines.map((line, index) => {
        const previous = snapshot.lines[index - 1];
        const date = new Date(line.at);
        const newDay = !previous || date.toDateString() !== new Date(previous.at).toDateString();
        return <li key={line.id}>
          {newDay && <div className="team-day">{date.toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"})}</div>}
          <Photo person={line}/><div><b>{line.name}</b><time dateTime={date.toISOString()}>{clock.format(date)}</time>
            <p dir="auto">{line.text}</p></div>
        </li>;
      })}
    </ol> : <div className="team-empty"><strong>No notes yet</strong><p>Team notes and captions appear here as people speak or type in the room.</p></div>}
  </section>;
}

function TeamStrip({snapshot, problem, clientId, transcript, sample = false}:{sample?:boolean; transcript?:boolean} & View) {
  const peers = snapshot?.peers ?? [];
  const label = snapshot ? teamStatus(snapshot, clientId) : problem || "Checking the room…";
  return <div className="team-strip">
    {!!peers.length && <div className="team-people" aria-label={peers.map(p => p.name).join(", ")}>
      {peers.map(p => <Photo key={p.id} person={p} />)}
    </div>}
    <span role="status" title={label} className={peers.length ? "is-live" : ""}>{label}</span>
    {!transcript && !clientId && <DesktopDownload />}
    <button type="button" className="f-pill is-accent" onClick={sample ? undefined : openTeamSection}>
      Open room <MeetingGlyph name="next"/>
    </button>
  </div>;
}

let refreshAnchor: (() => void) | undefined;
function anchorChanged() { refreshAnchor?.(); }

export function TeamSectionLive({portal,transcript,children}:{
  portal:string; transcript:boolean; receipt?:Invitation; children:ReactNode;
}) {
  const account = useAccount();
  const state = useSyncExternalStore(listen, current);
  const snapshot = state.snapshot?.me.id === account ? state.snapshot : undefined;
  return <>
    {transcript && snapshot ? <TeamTranscript snapshot={snapshot}/> : children}
    {onTeamServer && <div ref={transcript ? undefined : anchorChanged} data-team-anchor={transcript ? undefined : portal}>
      <TeamStrip {...state} transcript={transcript} snapshot={snapshot} problem={sessionChanged ? "Reload to refresh your sign-in" : account ? state.problem : "Sign in to ChatForm for live updates"}/>
    </div>}
  </>;
}

export function TeamSectionSpecimen() {
  const snapshot:SectionSnapshot = {
    me:{id:"ada",name:"Ada Moore"},
    peers:[{id:"ada",clientId:"1",name:"Ada Moore",cam:true,mic:false},{id:"eli",clientId:"2",name:"Eli Chen",cam:true,mic:true}],
    lines:[{id:"1",at:Date.UTC(2026,11,14,18,45),name:"Ada Moore",text:"Can you see the new drawing beside the samples?"},
      {id:"2",at:Date.UTC(2026,11,14,18,46),name:"Eli Chen",text:"Yes. I’ll attach the measurements here."}],
  };
  return <div className="team-example"><TeamTranscript snapshot={snapshot}/><TeamStrip snapshot={snapshot} sample/></div>;
}


/** A single stable WebView child. Moving the camera across the canvas or
 * opening another Grid must not tear down a WebRTC call. */
function MeetingFrame({account}:{account:string}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const disconnect = useRef<() => void>(() => {});
  const [ready,setReady] = useState(false);
  const [waiting,setWaiting] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaiting(true),11000);
    return () => {clearTimeout(timer); disconnect.current();};
  },[]);
  function connect() {
    disconnect.current();
    const target = frame.current?.contentWindow;
    if (!target) return;
    const session = chatBearer();
    const sameAccount = () => !!session && teamAccount() === account && chatBearer() === session;
    const {port1,port2} = new MessageChannel();
    let open = true, clientId = "";
    function leave(id:string) {
      if (sameAccount()) void chatApi(sectionPath + "/presence", {
        method:"POST",json:{clientId:id,state:"leave"},keepalive:true,
      }).catch(() => {});
    }
    port1.onmessage = async ({data}) => {
      const request = sectionRequest(data);
      if (!request || !open) return;
      if (!sameAccount()) {
        port1.postMessage({id:request.id,status:401,body:{error:"Sign in again."}});
        return;
      }
      const {id,path,json} = request;
      const seat = path === sectionPath + "/presence" ? data.data : null;
      try {
        const body = await chatApi<SectionSnapshot>(path, {
          ...(json ? {method:"POST",json} : {}),cache:"no-store",signal:AbortSignal.timeout(8000),
        });
        if (!open || !sameAccount()) {
          if (seat?.state === "joined") leave(seat.clientId);
          return;
        }
        if (body?.me && body.me.id !== account) {
          port1.postMessage({id,status:401,body:{error:"The account changed. Reopen the meeting."}});
          return;
        }
        if (body?.me?.id === account) {
          setReady(true);
          if (seat) clientId = seat.state === "joined" ? seat.clientId : "";
          show({snapshot:body,clientId});
        }
        port1.postMessage({id,status:200,body});
      } catch(e) {
        if (!open) return;
        setReady(true);
        port1.postMessage({id,status:e instanceof ApiError && e.status || 503,body:{error:e instanceof ApiError ? e.message : "Meeting unavailable."}});
      }
    };
    target.postMessage({type:"foundation:section"}, FORM_CHAT_SERVER.origin, [port2]);
    disconnect.current = () => {
      open = false;
      port1.close();
      if (clientId) leave(clientId);
      if (clientId && view.clientId === clientId) show({});
    };
  }
  return <>
    <iframe ref={frame} title="Form Industries video meeting" src={roomUrl + "?embed=1"}
      referrerPolicy="no-referrer" allow="camera; microphone; autoplay; clipboard-write"
      sandbox="allow-same-origin allow-scripts allow-modals allow-forms" onLoad={connect} />
    {!ready && waiting && <div className="team-blocked">The meeting is taking longer than expected.
      <button className="f-pill" type="button" onClick={() => void openExternal(roomUrl)}>Open in browser</button>
    </div>}
  </>;
}

// A desktop link opens the team conversation even for a teammate who has
// no local copy of the organizer's Grid. It never creates boards or joins.
export function TeamSectionHost() {
  const account = useAccount();
  const changedSession = useSessionChanged();
  useSharedFeed(account);
  const [mode, setMode] = useState<"expanded" | "grid" | "closed">("closed");
  const panel = useRef<HTMLElement>(null);
  const [joined,setJoined] = useState(false);
  useEffect(() => {
    if (FLOWFORM) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const open = () => setMode("expanded");
    const changed = (e:StorageEvent) => {
      if (e.key !== null && e.key !== "chatform-bearer:" + CHAT_SERVER) return;
      sessionChanged = true;
      for (const notify of sessions) notify();
      show({});
      setMode("closed");
    };
    window.addEventListener("storage",changed);
    const locate = () => {
      open();
      const until = Date.now() + 12000;
      const start = activeBoard()?.boardId;
      let switched = false;
      clearInterval(timer);
      timer = setInterval(() => {
        if (!panel.current || Date.now() > until) { clearInterval(timer); return; }
        const active = activeBoard()?.boardId;
        if (!switched) {
          if (start && active !== start && active !== "company") { clearInterval(timer); return; }
          if (!grids().some(g => g.id === "company")) return;
          switched = true;
          if (active !== "company") openGrid("company");
          else goGrid();
          return;
        }
        if (active !== "company") { clearInterval(timer); return; }
        const card = Object.values(getState().panels).find(p => p.meeting?.teamSection && !p.transcriptOf);
        if (!card) return;
        clearInterval(timer);
        requestSnap({ kind:"section", id:card.sectionId });
      },160);
    };
    const stop = listenTeamLink(locate, (board, portal) => {
      // A link cannot dismiss an existing room or accept a microphone prompt.
      if (panel.current) return toast("Close the team room and reopen this Huddle link.", "warn");
      const room = joinedRoom();
      if (room && (room.board !== board || room.huddleId !== portal) &&
        !["closed", "error"].includes(room.snapshot().status)) {
        return toast("You’re in another call. Reopen this link when you’re ready.", "warn");
      }
      clearInterval(timer);
      goToPlace(board, portal);
    });
    window.addEventListener("foundation:open-team-section",open);
    return () => {stop();clearInterval(timer);window.removeEventListener("storage",changed);window.removeEventListener("foundation:open-team-section",open);};
  }, []);
  useEffect(() => {
    if (mode === "closed") return;
    const update = () => setJoined(!!view.clientId && !!view.snapshot?.peers.some(p => p.clientId === view.clientId));
    update();
    return listen(update);
  }, [mode]);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || mode !== "grid") return;
    let rect: DOMRect | undefined;
    let docked: DOMRect | undefined;
    let measuredAt = { ...camera };
    const place = () => {
      const dx = camera.x - measuredAt.x + camera.left - measuredAt.left;
      const dy = camera.y - measuredAt.y + camera.top - measuredAt.top;
      const next = rect && rect.width >= 390 && rect.height >= 330 && rect.left + dx > 0 && rect.top + dy > 40 &&
        rect.right + dx <= innerWidth && rect.bottom + dy < innerHeight ? rect : undefined;
      el.classList.toggle("floating", !next);
      if (next) {
        if (docked?.width !== next.width) el.style.width = next.width + "px";
        if (docked?.height !== next.height) el.style.height = next.height + "px";
        el.style.transform = `translate3d(${next.x + dx}px,${next.y + dy}px,0)`;
      } else if (docked) el.removeAttribute("style");
      docked = next;
    };

    // Only the card and its parents below the camera can move it in world space.
    let frame = 0;
    const path: Element[] = [];
    const schedule = () => { frame ||= requestAnimationFrame(measure); };
    const moves = new MutationObserver(schedule);
    const sizes = new ResizeObserver(schedule);
    const clear = () => {
      moves.disconnect();
      sizes.disconnect();
      for (const node of path) node.removeEventListener("scroll", schedule);
      path.length = 0;
    };
    function measure() {
      frame = 0;
      if (!path.length) {
        let node = document.querySelector("[data-team-anchor]")?.closest(".meeting-stack");
        while (node && !node.classList.contains("world")) {
          path.push(node);
          moves.observe(node, { attributeFilter: ["style", "class", "hidden"] });
          node.addEventListener("scroll", schedule);
          node = node.parentElement;
        }
        if (path.length) sizes.observe(path[0]);
      }
      rect = path[0]?.getBoundingClientRect();
      measuredAt = { ...camera };
      place();
      if (path.some(node => node.getAnimations().some(a =>
        a.playState === "running" && a.effect?.getTiming().iterations !== Infinity
      ))) schedule();
    }
    refreshAnchor = () => { clear(); schedule(); };
    const off = onCamera(() => {
      if (!rect) return;
      if (camera.scale !== measuredAt.scale) schedule();
      else place();
    });
    measure();
    return () => {
      refreshAnchor = undefined;
      off();
      clear();
      cancelAnimationFrame(frame);
      el.removeAttribute("style");
      el.classList.remove("floating");
    };
  },[mode]);
  if (mode === "closed" || FLOWFORM) return null;
  return <section className={"team-room f-paper " + mode} ref={panel} role="dialog" aria-label="Form Industries meetings">
    <header>
      <strong>Form Industries <span>/</span> Meetings</strong>
      {account && <button type="button" className="f-pill" onClick={() => setMode(mode === "grid" ? "expanded" : "grid")}>
        {mode === "grid" ? "Expand" : "Show on Grid"}</button>}
      <button type="button" className="f-pill" onClick={() => setMode("closed")}>{joined ? "Leave and close" : "Close"}</button>
    </header>
    {!onTeamServer ? <div className="team-blocked">
      <strong>Use the Form Industries ChatForm server</strong>
      <p>Choose it in Settings to see the team here, or open the room in your browser.</p>
      <button type="button" className="f-pill is-accent" onClick={() => void openExternal(roomUrl)}>Open in browser</button>
    </div> : changedSession ? <div className="team-blocked">
      <p>Your ChatForm sign-in changed in another window.</p>
      <button type="button" className="f-pill is-accent" onClick={() => location.reload()}>Reload Foundation</button>
    </div> : account ? <MeetingFrame key={account} account={account}/> :
      <div className="team-auth wheel-own"><ChatSignIn note="Use your Form Industries account to see who’s in the room." onDismiss={() => setMode("closed")} /></div>}
  </section>;
}
