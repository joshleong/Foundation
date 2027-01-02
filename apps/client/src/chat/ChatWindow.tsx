import { useEffect, useState, type ReactNode } from "react";
import { inDesktopApp } from "../backend/native";
import { openExternal } from "../utils/media";
import { IconChevron, IconDownload } from "./Icons";
import { Pop } from "./Pop";
import { chatHref, chatWindow, nativeChat, openChatWindow, promptInstall } from "./window";
import { isNight, setNight } from "@foundation/ui";
import { logout } from "../lib/api";
import { goSettings } from "../lib/place";
import { NightOrb } from "../shell/NightOrb";
import { ChatProfile } from "./Gather";
import { GatherMark } from "./GatherArt";
import { CHAT_SERVER } from "./server";
import { FORM_CHAT_SERVER } from "./serverLogic";
import "./chatWindow.css";

/** ChatForm's mark and, under it, what the row no longer holds: your avatar and the server this is on (2026-12-31) */
export function ChatBrand({ sample = false, me = null, server }: { sample?: boolean; me?: { id: string; name: string } | null; server?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [avatar, setAvatar] = useState(false);
  const [copied, setCopied] = useState("");
  const team = CHAT_SERVER === FORM_CHAT_SERVER.origin;
  const hosted = !CHAT_SERVER && location.protocol === "https:" && !inDesktopApp();
  const instructions = team
    ? "In Foundation, go to Settings → General. Choose Form Industries as your chat server. Open ChatForm and sign in with your work Google account."
    : hosted ? "Join us in ChatForm with your Foundation account. " + location.origin + chatHref("")
    : CHAT_SERVER ? "Choose the same chat server in Foundation settings, then open ChatForm and sign in."
    : "Ask your Foundation admin for an invitation. On the server computer, open Servers and choose Invite someone under On your network.";
  return (
    <div className="chat-head-anchor">
      <h1>
        <button type="button" className="chat-brand" aria-label="ChatForm team and account"
          data-pop-anchor aria-expanded={open} onClick={() => { setOpen(!open); setCopied(""); }}>
          <GatherMark size={30} />ChatForm<IconChevron open={open} />
        </button>
      </h1>
      {open && <Pop label="Team and account" className="chat-brand-pop" onClose={() => setOpen(false)}>
        <div className="chat-pop-head">Bring a teammate to ChatForm</div>
        <p className="chat-pop-note">{instructions}</p>
        {(team || hosted) && <button className="chat-menu-item" type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(instructions);
            setCopied("Copied");
          } catch { setCopied("Select the text above to copy it"); }
        }}>{copied || (hosted ? "Copy sign-in link" : "Copy instructions")}</button>}
        <div className="chat-pop-rule" />
        {server && <div className="chat-appearance">On{server}</div>}
        {me && <button type="button" className="chat-menu-item" aria-haspopup="dialog" data-chat-profile onClick={() => { setOpen(false); setAvatar(true); }}>Edit your avatar</button>}
        <div className="chat-appearance">Appearance<NightOrb onToggle={() => setNight(!isNight())} /></div>
        {nativeChat
          ? <button type="button" className="chat-menu-item" onClick={() => { setOpen(false); goSettings("general"); }}>Foundation settings</button>
          : <a className="chat-menu-item" href="/#/settings/general" target="_blank" rel="noopener noreferrer">Foundation settings</a>}
        <button className="chat-menu-item" type="button" disabled={sample} onClick={async () => {
          await logout();
          window.location.reload();
        }}>Sign out of Foundation and ChatForm</button>
      </Pop>}
      <ChatProfile me={me} firstUse={chatWindow} open={avatar} onClose={() => setAvatar(false)} />
    </div>
  );
}

export function ChatWindowLink() {
  const label = chatWindow ? "Open Foundation" : nativeChat ? "Open as app, in its own window" : "Open as app: its own window, to install";
  const content = <>
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4M10 10l7-7m-6 0h6v6" />
    </svg>
  </>;
  if (nativeChat) return (
    <button type="button" className="chat-head-btn chat-window-link" data-tip={label} aria-label={label} data-chat-window
      onClick={() => void openChatWindow(chatWindow ? { kind: "show" } : { kind: "chat", hash: window.location.hash })}>
      {content}
    </button>
  );
  return (
    <a className="chat-head-btn chat-window-link" data-tip={label} aria-label={label} data-chat-window
      href={chatWindow ? "/#/board" : chatHref(window.location.hash)} target="_blank" rel="noopener noreferrer"
      onClick={e => {
        if (!inDesktopApp()) return;
        e.preventDefault();
        void openExternal(e.currentTarget.href);
      }}>
      {content}
    </a>
  );
}

export function InstallChat() {
  const [installed, setInstalled] = useState(() => window.matchMedia("(display-mode: standalone)").matches);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const done = () => setInstalled(true);
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, []);
  if (installed) return null;
  return (
    <div className="chat-head-anchor chat-install">
      <button type="button" className="chat-head-btn" data-pop-anchor data-install-chat
        aria-label="Install ChatForm" data-tip="Install ChatForm" aria-expanded={help} onClick={() => {
          if (help) return setHelp(false);
          const request = promptInstall();
          if (request) void request.catch(() => setHelp(true));
          else setHelp(true);
        }}>
        <IconDownload /><span>Install</span>
      </button>
      {help && <Pop label="Install ChatForm" className="chat-install-help" onClose={() => setHelp(false)}>
        <strong>ChatForm on your taskbar</strong>
        <p>{window.isSecureContext
          ? "In Edge or Chrome, look for Install ChatForm in the address bar or browser menu. If you already installed it, open ChatForm from Start."
          : "Open ChatForm over HTTPS or on localhost in Edge or Chrome to install it."}</p>
        <p>On Windows, right-click the running app and choose <b>Pin to taskbar</b>.</p>
        <button type="button" className="f-pill" onClick={() => setHelp(false)}>Got it</button>
      </Pop>}
    </div>
  );
}
