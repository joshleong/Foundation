import { Loading } from "./components/Loading";
import { Suspense, lazy, useEffect, useState } from "react";
import { ScreenPage } from "./screens/ScreenPage";
import { MotionConfig } from "motion/react";
import type { UserInfo } from "@foundation/protocol";
import { initNight } from "@foundation/ui";
import "@foundation/ui/tokens.css";
import { chatWindow, CHAT_PATH, nativeChat, nativeChatWindow, listenChatWindow, type FoundationTarget } from "./chat/window";
import { CHAT_SERVER } from "./chat/server";
import { goGrid, goSettings } from "./lib/place";
import { openPlace } from "./lib/openPlace";
import { Login } from "./login/Login";
import { FirstPhoto } from "./login/PhotoOffer";
import { restoreMeeting } from "./login/meetingReturn";
import { CalendarConnect } from "./settings/CalendarConnect";
import { MeetingDoor } from "./panels/MeetingDoor";
import { Shell } from "./shell/Shell";
import { BoardOutput } from "./presentation/BoardOutput";
import { Tip } from "./shell/Tip";
import { WindowControls } from "./shell/WindowControls";
import { ServerSwitch } from "./backend/switch";
import { FLOWFORM } from "./backend/line";
import { flyCards } from "./quick/fly";
import { setCardFlight } from "./state/store";
import { GateScreen } from "./backend/GateScreen";
import { SIGNED_OUT_EVENT } from "./backend/gates";
import { me, rememberMe, whoAmI } from "./lib/api";
import { UpdateShelf } from "./update/UpdateCard";
import { startUpdates } from "./update/updater";
import "./App.css";
import "./shell/shell.css";
import "./panels/live.css";
import "./shell/crew.css";
import "./shell/spaces.css";
import { initScrollbars } from "./lib/scrollbars";
import { ME_EVENT } from "./shell/photo";
import "./settings/settings.css";
// a phone's rules come last, over every surface's own (shell/phone.css)
import "./shell/phone.css";
import { installKeyboardFit } from "./lib/touch";

// cards that change section are seen to fly there (quick/fly.ts); on Beta they are just there, as they were
if (!FLOWFORM) setCardFlight(flyCards);

const DesignPage = lazy(() => import("./design/DesignPage").then((m) => ({ default: m.DesignPage })));
const Privacy = lazy(() => import("./privacy/Privacy").then((m) => ({ default: m.Privacy })));

initNight();
initScrollbars();
// while a phone's keyboard is up, the app is as tall as what is still in view
installKeyboardFit();
// the desktop app asks its signed feed for a new version a few seconds after it opens (inert in a browser)
// (a window that streams one grid is that grid and nothing else: presentation/BoardOutput.tsx)
const boardOutput = !FLOWFORM && new URLSearchParams(window.location.search).has("output");
if (!boardOutput && !nativeChatWindow) startUpdates();
if (chatWindow && !window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search + "#/chat");

/** the paper before there is anything on it: the loading figure, once the wait is long enough to notice */
const Boot = () => <div className="boot">{!FLOWFORM && <Loading size="page">{chatWindow ? "Opening ChatForm" : "Opening Foundation"}</Loading>}</div>;

function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

/**
 * Sign-in gate → the shell, which is the whole app (2026-11-15): Today (home, `#/today`),
 * the grids (`#/board`, and any `?board=…` / `?focus=…` link) and Settings (`#/settings/<tab>`)
 * are places inside it, so the top bar and the side menu never leave (lib/place.ts).
 *
 * #/design is the design language as a reference page of its own (open without a sign-in; Settings →
 * Design language shows it as a grid); #/design/sign-in shows the sign-in page even when signed in.
 * #/privacy is open to anyone (the Chrome Web Store links to it).
 *
 * The sign-in page stays over the shell until its dissolve has run, so
 * signing in turns into the board rather than cutting to it. Back from
 * flowform's Google sign-in in the browser (?arrive), it dissolves on arrival.
 */
function App() {
  const [user, setUser] = useState<UserInfo | null | undefined>(undefined);
  const route = useHashRoute();
  const [arrive] = useState(() => new URLSearchParams(window.location.search).has("arrive"));
  /** the sign-in page is still dissolving over the shell */
  const [veil, setVeil] = useState(arrive);
  const [askCalendar, setAskCalendar] = useState(false);
  /** signed in here, in this window: a new person is offered a picture (login/PhotoOffer.tsx) */
  const [justIn, setJustIn] = useState(false);
  const [fromChat, setFromChat] = useState<FoundationTarget | null>(null);
  useEffect(() => listenChatWindow(setFromChat), []);

  // ChatForm may be the first window opened. Wake the other sign-in screen without
  // reloading away a pending grid request. Storage never supplies the signed-in identity.
  const userId = user?.id;
  useEffect(() => {
    if (!nativeChat) return;
    let active = true;
    const changed = (e: StorageEvent) => {
      if (e.key === null || e.key === "foundation-server" || e.key === "chatform-server") return window.location.reload();
      if (userId && e.key === "foundation-me" && !e.newValue) {
        // Logout forgets the local profile before revoking either server's session.
        // Hide it immediately, then reload on the signed-out broadcast below.
        setUser(null);
        setFromChat(null);
        return;
      }
      if (e.key === "foundation-me" && e.newValue) {
        void me().then(({ user: account }) => {
          if (!active || !account) return;
          if (userId && account.id !== userId) window.location.reload();
          else setUser(account);
        }).catch(() => { /* wait for a successful sign-in */ });
      }
      if (userId && CHAT_SERVER && e.key === "chatform-bearer:" + CHAT_SERVER) {
        // A change of account invalidates the old sockets, room and cached messages.
        if (e.oldValue) return window.location.reload();
        void import("./chat/model").then(({ startChat }) => { if (active) startChat(); });
      }
    };
    window.addEventListener("storage", changed);
    return () => { active = false; window.removeEventListener("storage", changed); };
  }, [userId]);

  // A browser tab and the installed window share a session. Never leave old conversations on screen after sign-out.
  useEffect(() => {
    if (FLOWFORM || (!user && !nativeChat) || typeof BroadcastChannel === "undefined") return;
    const peers = new BroadcastChannel("foundation:session");
    peers.onmessage = event => {
      if (event.data === "signed-out") window.location.reload();
    };
    return () => peers.close();
  }, [user]);

  // a new photo (shell/Profile.tsx) is who's signed in, a little changed
  useEffect(() => {
    const changed = (e: Event) => setUser((e as CustomEvent<UserInfo>).detail);
    window.addEventListener(ME_EVENT, changed);
    return () => window.removeEventListener(ME_EVENT, changed);
  }, []);

  useEffect(() => {
    void whoAmI().then((r) => setUser(current => nativeChat && current !== undefined ? current : r.user));
    if (arrive && new URLSearchParams(window.location.search).has("arrive")) {
      const target = FLOWFORM ? "" : restoreMeeting();
      if (target.startsWith(CHAT_PATH + "#/chat")) {
        window.location.replace(target);
        return;
      }
      const chat = target.startsWith("#/chat");
      const meeting = chat ? "" : target;
      window.history.replaceState(null, "", window.location.pathname + meeting + window.location.hash);
      if (chat && !window.location.hash) window.location.replace(target);
    }
  }, [arrive]);
  // flowform-server no longer knows the session (it expired, or was signed out elsewhere): the sign-in page
  useEffect(() => {
    const out = () => {
      rememberMe(null);
      setUser(null);
    };
    window.addEventListener(SIGNED_OUT_EVENT, out);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, out);
  }, []);

  const preview = route.startsWith("#/design/sign-in");
  const isDesign = route.startsWith("#/design") && !preview;
  const isPrivacy = route.startsWith("#/privacy");
  // a room display's own page (screens/ScreenPage.tsx): not a person's sign-in, never the sign-in page
  const isScreen = !FLOWFORM && route.startsWith("#/screen");

  const signedOut = preview || !user || veil;

  // Shell has now mounted its board listener. A request during sign-in waits here.
  useEffect(() => {
    if (!fromChat) return;
    if (fromChat.kind === "settings") goSettings("general");
    else {
      if (isDesign || isPrivacy || isScreen || preview) return goGrid();
      if (signedOut) return;
      openPlace(fromChat);
    }
    setFromChat(null);
  }, [fromChat, signedOut, isDesign, isPrivacy, isScreen, preview]);

  useEffect(() => {
    if (isDesign) document.title = "Foundation — Design language";
    else if (isPrivacy) document.title = "Foundation — Privacy";
    else if (chatWindow && signedOut) document.title = "ChatForm · Sign in";
    else if (user === undefined && !preview) document.title = "Foundation";
    else if (signedOut) document.title = "Foundation — Sign in";
  }, [isDesign, isPrivacy, preview, user, signedOut]);

  const content = isScreen ? (
    <ScreenPage />
  ) : isDesign ? (
    <>
      <Suspense fallback={<Boot />}>
        <DesignPage />
      </Suspense>
      <WindowControls />
      <Tip />
    </>
  ) : isPrivacy ? (
    <>
      <Suspense fallback={<Boot />}>
        <Privacy />
      </Suspense>
      <Tip />
      <WindowControls />
    </>
  ) : user === undefined && !preview ? (
    <>
      <Boot />
      <ServerSwitch day />
      <WindowControls />
    </>
  ) : (
    <>
      {user && <Shell user={user} route={preview ? "#/board" : route} titleActive={!signedOut} />}
      {!FLOWFORM && user && !signedOut && !chatWindow && !route.startsWith("#/chat") && askCalendar && <CalendarConnect key={user.id} onDismiss={() => setAskCalendar(false)} />}
      {!FLOWFORM && user && !signedOut && !chatWindow && !route.startsWith("#/chat") && justIn && <FirstPhoto key={`photo ${user.id}`} user={user} waits={route.startsWith("#/settings")} />}
      {!FLOWFORM && user && !signedOut && <MeetingDoor />}
      {(preview || !user || veil) && (
        <Login
          arriving={veil && arrive && !!user}
          onSignedIn={(u) => {
            rememberMe(u);
            setUser(u);
            setVeil(true);
          }}
          onGone={() => {
            setVeil(false);
            setAskCalendar(true);
            setJustIn(true);
            // signing in from the preview goes in
            if (preview) window.location.hash = "";
          }}
        />
      )}
      {/* over the sign-in page (always day), the card wears day too */}
      {!nativeChatWindow && <UpdateShelf day={preview || !user || veil} />}
      {/* signed in, the server's pill is in the top bar; before that there's no bar, so it keeps the corner */}
      {signedOut && <ServerSwitch day />}
      <WindowControls day={preview || !user || veil} />
      <Tip />
    </>
  );

  return (
    <MotionConfig reducedMotion="user">
      {content}
      {/* update required (426) and maintenance (503) stop everything (backend/GateScreen.tsx) */}
      {FLOWFORM && !isDesign && !isPrivacy && <GateScreen />}
    </MotionConfig>
  );
}

// what this window is stays as it was opened, whatever its hash becomes
export default boardOutput ? BoardOutput : App;
