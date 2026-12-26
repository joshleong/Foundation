/**
 * The display's own page (docs/screens.md): `#/screen`, opened once in the room display's browser
 * (a Vibe Board, a TV, a kiosk computer) and left open.
 *
 * Not paired: a code in large type and where to type it; a fresh code once it runs out. Paired and
 * given nothing: its name, at rest. Given a grid: the grid itself, live, with no chrome (the shell's
 * presenting floor, as a watched build uses), framed whole (or on the section it was given) and kept
 * framed as the grid grows, or following the view of the person who pressed Follow me (lead.ts); touch
 * can still pan and zoom it. The display asks every few seconds what it should show, and reloads onto
 * a new grid, as Control's receiver page does.
 */
import { useEffect, useRef, useState } from "react";
import type { UserInfo } from "@foundation/protocol";
import { ApiError } from "../backend/errors";
import { api } from "../lib/api";
import { Shell } from "../shell/Shell";
import { getState, requestSnap } from "../state/store";
import { showPicture } from "../components/ImageView";
import { setUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { fitView, pictureOf, viewOf } from "./view";
import { screenHello, screenMe, spacedCode, type Me, type Showing } from "./api";
import "../timeline/watch.css";
import "./screens.css";

const ASK_MS = 3000;
/** a person who touched the grid keeps their view this long before it is framed again */
const HANDS_OFF_MS = 60_000;
const REFRAME_MS = 20_000;
/** while it follows someone, a touch holds the view only this long: the presenter gets the wall back */
const FOLLOW_HANDS_OFF_MS = 8_000;

export type Phase = { at: "starting" } | { at: "pending"; code: string; expires: number } | { at: "rest"; name: string } | { at: "showing"; name: string; showing: Showing } | { at: "lost"; why: string };

/** the same grid framed another way (a section, someone's view) is not another thing to load */
const framing = (s: Showing) => `${s.board}|${s.section ?? ""}|${s.follow ?? ""}`;

/** the grid on the wall: the real shell, its chrome away, framed and kept framed */
function ScreenGrid({ showing }: { showing: Showing }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  useEffect(() => {
    void api<{ user: UserInfo | null }>("/api/me").then((r) => setUser(r.user));
    setUi({ presenting: true, watching: true });
    // the presenting floor's faded carriers, and a screen's own rule for what it never shows (screens.css, watch.css)
    document.body.classList.add("is-presenting", "is-room-screen");
    return () => document.body.classList.remove("is-presenting", "is-room-screen", "is-led");
  }, []);
  useEffect(() => {
    if (!user) return;
    document.body.classList.toggle("is-led", showing.follow !== null);
    let touched = 0;
    let seen = "";
    // a touch holds the view a while; then the presenter's is put back, whether or not they have moved since
    const touch = () => {
      touched = Date.now();
      seen = "";
    };
    const followed = () => {
      const who = showing.follow === null ? undefined : (activeBoard()?.awareness.getStates().get(showing.follow) as { view?: unknown; picture?: unknown } | undefined);
      const view = viewOf(who?.view);
      return view && { view, picture: pictureOf(who?.picture) };
    };
    const frame = () => {
      const f = followed();
      showPicture(f?.picture ?? null);
      const section = showing.section && getState().sections[showing.section] ? showing.section : null;
      requestSnap(f ? { kind: "view", ...fitView(f.view, window.innerWidth, window.innerHeight) } : section ? { kind: "section", id: section } : { kind: "all" });
    };
    // following: each move of theirs, as it reaches this screen. While their window is off the grid (a dropped
    // connection) the view stays where it was; the server says when they are gone, and the grid is framed whole
    const follow = () => {
      const f = followed();
      const key = JSON.stringify(f);
      if (!f || key === seen || Date.now() - touched < FOLLOW_HANDS_OFF_MS) return;
      seen = key;
      frame();
    };
    const following = showing.follow === null ? undefined : setInterval(follow, 100);
    // the first frame once the grid has come in, then again while nobody is holding the view
    const first = setInterval(() => {
      if (activeBoard()?.status !== "live") return;
      clearInterval(first);
      frame();
    }, 200);
    const again = setInterval(() => Date.now() - touched > HANDS_OFF_MS && !followed() && frame(), REFRAME_MS);
    window.addEventListener("pointerdown", touch, true);
    window.addEventListener("wheel", touch, true);
    window.addEventListener("resize", frame);
    return () => {
      clearInterval(first);
      clearInterval(again);
      clearInterval(following);
      window.removeEventListener("pointerdown", touch, true);
      window.removeEventListener("wheel", touch, true);
      window.removeEventListener("resize", frame);
    };
  }, [user, showing.section, showing.follow]);
  if (!user) return <div className="screen-page" />;
  return (
    <>
      <Shell user={user} route="#/board" titleActive={false} />
      <div className="screen-tag" aria-hidden>
        {showing.boardName}
      </div>
    </>
  );
}

export function ScreenPage() {
  const [phase, setPhase] = useState<Phase>({ at: "starting" });
  const shown = useRef("");
  /** the server's build when this page first asked */
  const build = useRef<string | undefined>(undefined);
  /** when the code on show runs out; 0 while none is shown */
  const codeUntil = useRef(0);

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const next = (ms = ASK_MS) => (timer = setTimeout(() => void ask(), ms));
    const hello = async () => {
      const said = await screenHello();
      if (said.state === "pending" && said.code) {
        codeUntil.current = said.codeExpires ?? 0;
        setPhase({ at: "pending", code: said.code, expires: said.codeExpires ?? 0 });
      }
    };
    const ask = async () => {
      try {
        const me: Me = await screenMe();
        if (gone) return;
        // the server was updated: a display is left open for weeks, so it loads the new page itself
        build.current ??= me.build;
        if (me.build !== build.current) return void window.location.reload();
        if (me.state === "pending") {
          // the code is told once, by hello: a page without one (a reload) or a run-out one asks again
          if (codeUntil.current < Date.now() + 2000) await hello();
          return next();
        }
        const s = me.screen!;
        const key = s.showing?.board ?? "";
        if (shown.current && key !== shown.current) return void window.location.reload();
        if (s.showing) {
          shown.current = key;
          const url = new URL(window.location.href);
          if (url.searchParams.get("board") !== s.showing.board) {
            url.searchParams.set("board", s.showing.board);
            window.history.replaceState(null, "", url);
          }
          setPhase((p) => (p.at === "showing" && framing(p.showing) === framing(s.showing!) ? p : { at: "showing", name: s.name, showing: s.showing! }));
        } else setPhase({ at: "rest", name: s.name });
        next();
      } catch (e) {
        if (gone) return;
        if (e instanceof ApiError && e.status === 401) {
          // forgotten while it showed a grid: start again from a clean page
          if (shown.current) return void window.location.reload();
          // not a screen yet, or forgotten: say hello and show a code
          try {
            await hello();
          } catch (h) {
            setPhase({ at: "lost", why: h instanceof Error ? h.message : String(h) });
          }
          return next();
        }
        setPhase((p) => (p.at === "showing" ? p : { at: "lost", why: e instanceof Error ? e.message : String(e) }));
        next(ASK_MS * 2);
      }
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  // a pending code's minutes, counted down so the person knows it's live
  const [, tick] = useState(0);
  useEffect(() => {
    if (phase.at !== "pending") return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [phase.at]);

  if (phase.at === "showing") return <ScreenGrid key={phase.showing.board} showing={phase.showing} />;
  return <ScreenFace phase={phase} />;
}

/** what the display shows before it has a grid: its code, its name at rest, or why it can't reach Foundation */
export function ScreenFace({ phase, demo = false }: { phase: Exclude<Phase, { at: "showing" }>; demo?: boolean }) {
  return (
    <main className={`screen-page f-room${demo ? " is-demo" : ""}`} data-screen={phase.at}>
      <p className="screen-eyebrow">Foundation · Screen</p>
      {phase.at === "pending" ? (
        <>
          <h1 className="screen-code" aria-label={`Code ${phase.code.split("").join(" ")}`}>
            {spacedCode(phase.code)}
          </h1>
          <p className="screen-lead">To put a grid on this screen, open Foundation on your computer, then Clipboard › Screens › Pair a screen, and type this code.</p>
          <p className="screen-small">The code changes in {Math.max(1, Math.ceil((phase.expires - Date.now()) / 60_000))} min.</p>
        </>
      ) : phase.at === "rest" ? (
        <>
          <h1 className="screen-name">{phase.name}</h1>
          <p className="screen-lead">Ready. Choose a grid for it in Foundation: Clipboard › Screens.</p>
        </>
      ) : phase.at === "lost" ? (
        <>
          <h1 className="screen-name">Can't reach Foundation</h1>
          <p className="screen-lead">{phase.why}</p>
          <p className="screen-small">Trying again every few seconds.</p>
        </>
      ) : (
        <h1 className="screen-name">Foundation</h1>
      )}
    </main>
  );
}
