import { useEffect, useRef, useState } from "react";
import { uid } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { goChat } from "../lib/place";
import { portraitPng } from "../login/portraits";
import { colours, swatchOrder, coat, expression } from "../panels/figureColours";
import { firstName } from "../panels/togetherLooks";
import { announce, uploadPhoto } from "../shell/photo";
import { PartyAvatar } from "./Avatar";
import { Modal } from "./Dialogs";
import { Portrait } from "./GatherArt";
import { DETAILS, readLook, startingLook, type Look } from "./gatherLook";
import { rememberPortrait, usePortraitChoice } from "./portraitChoice";
import { getChat, useChat } from "./model";

export { GatherMark, GatherPeople } from "./GatherArt";

const haircuts = ["Fringe", "Curls", "Topknot", "Tuft", "Side part"];
const extras = { plain: "None", glasses: "Glasses", headphones: "Headphones" };
type Person = { id: string; name: string };

export function ChatProfile({ me, firstUse }: { me: Person | null; firstUse?: boolean }) {
  const chat = useChat();
  if (FLOWFORM || !chat.loaded || !me || chat.me?.id !== me.id) return null;
  const person = chat.people.find(p => p.kind === "person" && p.id === me.id);
  return <Profile key={me.id} me={me} color={person?.color} firstUse={firstUse} device={chat.remote} />;
}

function Profile({ me, color, firstUse, device }: {
  me: Person; color?: string; firstUse?: boolean; device: boolean;
}) {
  const choice = usePortraitChoice(me.id);
  const [open, setOpen] = useState(() => firstUse && choice === null ? "welcome" : "");
  const close = () => {
    if (open === "welcome" && choice === null) rememberPortrait(me.id, "skipped");
    setOpen("");
  };

  const save = async (look: Look, svg: SVGSVGElement, request: string) => {
    if (!device) {
      const image = await portraitPng(svg);
      if (getChat().me?.id !== me.id || getChat().remote) throw new Error("Your account changed. Open your profile again.");
      announce(await uploadPhoto(image, request));
    }
    if (!rememberPortrait(me.id, JSON.stringify(look)) && device) throw new Error("Allow site storage to keep your avatar on this device.");
    setOpen("");
  };

  return <>
    <button type="button" className="gather-profile" aria-label="Edit your ChatForm avatar" aria-haspopup="dialog"
      aria-expanded={!!open} data-tip={`${me.name} · Edit avatar`} data-chat-profile onClick={() => setOpen("edit")}>
      <PartyAvatar party={{ ...me, color, kind: "person" }} size={32} />
    </button>
    {open && <AvatarEditor name={me.name} initial={readLook(choice) ?? startingLook(me.name)} first={open === "welcome"}
      device={device} onSave={save} onClose={close} />}
  </>;
}

interface EditorProps {
  name: string;
  initial: Look;
  first?: boolean;
  device?: boolean;
  demo?: boolean;
  onClose(): void;
  onSave(look: Look, svg: SVGSVGElement, request: string): Promise<void>;
}

function AvatarEditor({ name, initial, first, device, demo, onClose, onSave }: EditorProps) {
  const [look, setLook] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const request = useRef("");
  const preview = useRef<HTMLSpanElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!demo) title.current?.focus({ preventScroll: true });
  }, [demo]);
  const choose = (change: Partial<Look>) => {
    request.current = "";
    setWhy("");
    setLook({ ...look, ...change });
  };
  const save = async () => {
    const svg = preview.current?.querySelector("svg");
    if (!svg || busy) return;
    setBusy(true);
    setWhy("");
    try {
      await onSave(look, svg, request.current ||= uid("photo"));
    } catch (e) {
      setWhy(e instanceof Error ? e.message : "Couldn’t save your avatar. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return <Modal label="Your ChatForm avatar" className="gather-editor" inline={demo} onClose={() => !busy && onClose()}>
    <header className="gather-intro">
      <span ref={preview} className="gather-preview" data-gather-preview><Portrait look={look} size={96} /></span>
      <div>
        <h3 ref={title} tabIndex={-1} className="chat-modal-title">{first ? `Welcome, ${firstName(name)}` : "Your avatar"}</h3>
        <p className="chat-modal-lede">{demo ? "Try a look for ChatForm. This preview stays here." : device
          ? "Only you see this avatar, on this device."
          : "Saving replaces your Foundation profile picture for everyone on this server."}</p>
      </div>
    </header>
    <div className="gather-options" role="group" aria-label="Hair">
      {haircuts.map((label, hair) => (
        <button key={hair} type="button" aria-pressed={look.hair === hair} aria-label={label} data-tip={label} data-gather-hair={hair}
          disabled={busy} onClick={() => choose({ hair })}>
          <Portrait look={{ ...look, hair }} size={52} />
        </button>
      ))}
    </div>
    <div className="gather-options" role="group" aria-label="Color">
      {swatchOrder.map(hue => (
        <button key={hue} type="button" aria-pressed={look.hue === hue} aria-label={colours[hue].name} data-tip={colours[hue].name} data-gather-hue={hue}
          disabled={busy} onClick={() => choose({ hue })}>
          <svg viewBox="0 0 32 32" aria-hidden>
            <circle cx="16" cy="16" r="16" fill={coat(hue)} />
            {look.hue === hue && <path d="m11 16 3.5 3.5 6.5-7" fill="none" stroke={expression(hue)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
          </svg>
        </button>
      ))}
    </div>
    <div className="chat-seg is-wide" role="group" aria-label="Accessory">
      {DETAILS.map(detail => (
        <button key={detail} type="button" className={`chat-seg-btn${look.detail === detail ? " is-on" : ""}`}
          aria-pressed={look.detail === detail} data-gather-detail={detail} disabled={busy}
          onClick={() => choose({ detail })}>{extras[detail]}</button>
      ))}
    </div>
    {why && <p className="chat-modal-why" role="alert">{why}</p>}
    <footer className="chat-modal-foot">
      {first && !demo && <button type="button" className="gather-browse" disabled={busy}
        onClick={() => { onClose(); goChat("chat", "browse"); }}>Browse channels</button>}
      <button type="button" className="f-pill" disabled={busy} onClick={onClose} data-gather-skip>
        {demo ? "Reset" : first ? "Skip" : "Cancel"}
      </button>
      <button type="button" className="f-pill is-accent" disabled={busy} onClick={() => void save()} data-gather-save>
        {busy ? "Saving…" : demo ? "Preview" : "Use avatar"}
      </button>
    </footer>
  </Modal>;
}

export function GatherDesign() {
  const [version, reset] = useState(0);
  const [look, setLook] = useState(startingLook("Kai"));
  return <div className="gather-design">
    <AvatarEditor key={version} name="Kai" initial={startingLook("Kai")} first demo
      onSave={async (chosen) => setLook(chosen)}
      onClose={() => { reset(version + 1); setLook(startingLook("Kai")); }} />
    <div className="gather-sample"><Portrait look={look} size={32} /> Kai Moreno</div>
  </div>;
}
