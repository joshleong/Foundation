/**
 * ChatForm on a server of its own (chat/server.ts), the parts a person sees:
 *
 *  - **ChatSignIn**: where the Chat tab is until this device is signed in on the chat server. One press opens
 *    Google in the system browser; meanwhile this panel shows the code of eight (login/SignInCode.tsx), which the
 *    browser shows back before asking "This is me" (apps/chatserver/src/app_signin.rs). Nothing is signed in until
 *    that press. A local test server offers its email-only sign-in instead. Blue, never violet: a person signs in.
 *  - The setting itself is Settings → General → ChatForm's server (settings/ChatServerSetting.tsx).
 *  - **ChatServerNote**: the strip's right end, in place of the Foundation server's note: which chat server, and
 *    who this device is there.
 *
 * The views are presentational, so `#/design` draws them from fixtures.
 */

import { useEffect, useRef, useState } from "react";
import { FLOWFORM } from "../backend/line";
import { GatherPeople } from "./GatherArt";
import { goSettings } from "../lib/place";
import { chatServerName, FORM_CHAT_SERVER } from "./serverLogic";
import { initAsciiWind2 } from "../login/asciiWind2";
import { SignInCode } from "../login/SignInCode";
import { BrowserChoice } from "../login/BrowserChoice";
import { browserProfiles, lastProfile, openSignIn, type BrowserProfile } from "../login/browsers";
import { CHAT_REMOTE, CHAT_SERVER_NAME, chatBegin, chatConfig, chatDevLogin, chatPoll, type ChatServerConfig } from "./server";
import { chatSignedIn, useChat } from "./model";
import "./chat.css";

const inDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

// ---------------------------------------------------------------- signing in

export interface ChatSignInViewProps {
  /** the chat server, as a person would say it */
  server: string;
  /** what the server offers: null while it's being asked */
  config: Pick<ChatServerConfig, "google" | "devLogin" | "app"> | null;
  /** why the server couldn't be asked, or why the sign-in didn't finish */
  error?: string;
  /** the store's own line (a sign-in that ended) */
  note?: string;
  /** Google is open in the browser: the code this window shows */
  code?: string | null;
  /** the sign-in page's address, for when the browser didn't open it (a blocked new tab) */
  link?: string | null;
  waiting?: boolean;
  busy?: boolean;
  /** the desktop app: this computer's browser profiles, when there is more than one to choose between */
  profiles?: BrowserProfile[];
  onGoogle?(profile?: BrowserProfile): void;
  /** the desktop app: open the link again where it was opened */
  onReopen?(): void;
  onCancel?(): void;
  onDev?(email: string, name: string): void;
  onRetry?(): void;
  onSettings?(): void;
}

export function ChatSignInView(p: ChatSignInViewProps) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const team = p.server === chatServerName(FORM_CHAT_SERVER.origin);
  const canApp = !!p.config && (p.config.app ?? p.config.google);
  return (
    <div className={FLOWFORM ? "chat-tab-empty chat-signin" : "chat-tab-empty chat-signin is-gather"} data-chat-signin>
      {!FLOWFORM && !p.waiting && <GatherPeople />}
      <div className="f-eyebrow">{team ? "Form Industries" : "Foundation"}</div>
      <h2>{p.waiting ? "Check your code" : FLOWFORM ? "Sign in to ChatForm" : "Welcome to ChatForm"}</h2>
      {!p.waiting && !p.error && (
        <p>{p.note || (team && !FLOWFORM ? "Sign in with your Form Industries Google account to join your team in chat and video meetings." : team ? "Use your Form Industries Google account for messages and video meetings." : "Your grids stay on Foundation.")}</p>
      )}
      {p.waiting ? (
        <div className="chat-signin-wait" role="status">
          {p.code && <SignInCode code={p.code} />}
          <div className="chat-signin-acts">
            {p.link && (
              <a className="f-pill login-btn" href={p.link} target="_blank" rel="noreferrer" onClick={(e) => { if (p.onReopen) { e.preventDefault(); p.onReopen(); } }} data-chat-signin-link>
                Reopen Google
              </a>
            )}
            <button type="button" className="login-or" onClick={p.onCancel}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          {p.error && (
            <p className="chat-signin-error" role="alert">
              {p.error}
            </p>
          )}
          {!p.config && !p.error && <p className="chat-signin-note" role="status">Checking sign-in options…</p>}
          <div className="chat-signin-acts">
            {canApp && !!p.profiles?.length && <BrowserChoice profiles={p.profiles} last={lastProfile()} busy={p.busy} onPick={(profile) => p.onGoogle?.(profile)} />}
            {canApp && !p.profiles?.length && (
              <button type="button" className="f-pill login-btn is-accent" disabled={p.busy} onClick={() => p.onGoogle?.()} data-chat-signin-google>
                {p.busy ? "Opening Google…" : "Sign in with Google"}
              </button>
            )}
            {!p.config && p.error && (
              <button type="button" className="f-pill login-btn" onClick={p.onRetry}>
                Try again
              </button>
            )}
            <button type="button" className="login-or" onClick={p.onSettings}>
              Change server
            </button>
          </div>
          {p.config && !canApp && !p.config.devLogin && <p className="chat-signin-note">Google sign-in isn't set up on {p.server} yet. Whoever runs it adds its Google client; then this button appears.</p>}
          {p.config?.devLogin && (
            <form
              className="chat-signin-dev"
              onSubmit={(e) => {
                e.preventDefault();
                if (email.trim()) p.onDev?.(email.trim(), name.trim());
              }}
            >
              <span className="chat-signin-dev-cap">A test server on this computer: sign in with an address alone</span>
              <label className="chat-field">
                <span>Email</span>
                <span className="chat-field-input">
                  <input value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.stopPropagation()} type="email" placeholder="you@formindustries.co" autoComplete="email" data-chat-signin-email />
                </span>
              </label>
              <label className="chat-field">
                <span>Name</span>
                <span className="chat-field-input">
                  <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder="Your name" autoComplete="name" />
                </span>
              </label>
              <button type="submit" className="f-pill" disabled={p.busy || !email.trim()} data-chat-signin-dev>
                Sign in
              </button>
            </form>
          )}
        </>
      )}
      <p className="chat-signin-note chat-signin-address">{p.server}</p>
    </div>
  );
}

export function ChatSignIn({ note, onDismiss }: { note?: string; onDismiss?: () => void }) {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => initAsciiWind2(page.current!), []);
  const [config, setConfig] = useState<ChatServerConfig | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"opening" | "dev" | { code: string; url: string; profile?: BrowserProfile } | null>(null);
  const [profiles, setProfiles] = useState<BrowserProfile[]>([]);
  const attempt = useRef<AbortController | null>(null);
  const pending = step && typeof step === "object" ? step : null;

  const ask = () => {
    setError("");
    chatConfig().then(setConfig, (e: Error) => setError(e.message));
  };
  useEffect(() => {
    ask();
    void browserProfiles().then(setProfiles);
    // leaving the panel ends the wait (the server's attempt expires by itself in five minutes)
    return () => attempt.current?.abort();
  }, []);

  const cancel = () => {
    attempt.current?.abort();
    attempt.current = null;
    setStep(null);
  };

  const google = async (profile?: BrowserProfile) => {
    const controller = new AbortController();
    attempt.current = controller;
    const { signal } = controller;
    setError("");
    setStep("opening");
    // Open within the click so browsers allow it. A blocked popup still has a link.
    const tab = inDesktop ? null : window.open("", "_blank");
    if (tab) {
      tab.opener = null;
      signal.addEventListener("abort", () => tab.close(), { once: true });
    }
    try {
      const { url, poll, code, expiresIn } = await chatBegin(signal);
      if (signal.aborted) return;
      setStep({ code, url, profile });
      if (tab && !tab.closed) tab.location.replace(url);
      else if (inDesktop) await openSignIn(url, profile);
      const until = Date.now() + expiresIn * 1000;
      while (!signal.aborted && Date.now() < until) {
        await new Promise((ok) => setTimeout(ok, 1500));
        if (signal.aborted) return;
        const r = await chatPoll(poll, signal);
        if (signal.aborted) return;
        if (r.status === "ok" && r.user) return chatSignedIn(r.user);
        if (r.status === "error") throw new Error(r.error ?? "The sign-in didn't finish.");
      }
      if (!signal.aborted) throw new Error("The sign-in timed out. Try again.");
    } catch (e) {
      tab?.close();
      // a command of the app's own says no in a plain string
      if (!signal.aborted) setError(typeof e === "string" ? e : (e as Error).message);
    } finally {
      if (attempt.current === controller) {
        attempt.current = null;
        setStep(null);
      }
    }
  };

  const dev = async (email: string, name: string) => {
    setError("");
    setStep("dev");
    try {
      chatSignedIn(await chatDevLogin(email, name));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStep(null);
    }
  };

  return (
    <div ref={page} className="chat-signin-page ascii-wind" data-ascii-wind>
      <ChatSignInView
        server={CHAT_SERVER_NAME}
        config={config}
        error={error}
        note={note}
        code={pending?.code}
        link={pending?.url}
        waiting={!!pending}
        busy={!!step}
        profiles={profiles}
        onGoogle={(profile) => void google(profile)}
        onReopen={inDesktop && pending ? () => void openSignIn(pending.url, pending.profile).catch((e) => setError(String(e))) : undefined}
        onCancel={cancel}
        onDev={(e, n) => void dev(e, n)}
        onRetry={ask}
        onSettings={() => { onDismiss?.(); goSettings("general"); }}
      />
    </div>
  );
}

// ---------------------------------------------------------------- the strip's note

export function ChatServerNoteView({ server, who, onPress }: { server: string; who?: string; onPress?(): void }) {
  return (
    <button type="button" className="server-note" onClick={onPress} data-tip="The chat server ChatForm is on, on this device: open its setting" data-chat-server-note>
      Chat server · {server}
      {who ? ` · ${who}` : ""}
    </button>
  );
}

export function ChatServerNote() {
  const s = useChat();
  if (!CHAT_REMOTE) return null;
  return <ChatServerNoteView server={CHAT_SERVER_NAME} who={s.account?.name} onPress={() => goSettings("general")} />;
}
