/**
 * The clipboard: what you've captured, recorded and heard, in Today's room (2026-12-23, Josh: "more
 * like the foundation today page, but more glass morphism more icons, the record features should be
 * pinned to the top").
 *
 * The bar stands at the top whatever is under it: Capture, Record, Meeting (Deck.tsx), or the recording
 * that is running (LiveTake.tsx), and at its right end the room's screens and the devices to send to.
 * One of them at a time unfolds under it. Then the tabs: Captures, Recordings, Meetings, and Received and
 * Vault where the shell has them. Press a picture to mark it up (ClipEditor.tsx), a recording or a meeting
 * to play it, read it, write on it and keep it on a grid (TalkView.tsx). Pull one off the board and it goes
 * where you drop it, with its notes; drop or paste a picture on the board and it is kept (dropIn.ts). The
 * same surface is the top bar's tool in Foundation's window and the whole of the tray's window.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { VaultGlyph, VaultRoom, type VaultDoor } from "@foundation/vault";
import "@foundation/vault/vault.css";
import { Drawer, Tabs, Tick, Well } from "./Bits";
import { useChoices } from "./choices";
import { CLIP_MIME, clipLine, clipTitle, clock, dayTime, hasWords, type Clip, type ClipKind, type FrameInfo } from "./clip";
import { ClipEditor } from "./ClipEditor";
import { Deck } from "./Deck";
import { mayBring, pictures, readBrought, type Brought } from "./dropIn";
import { CaptureGlyph, DownloadGlyph, FolderGlyph, MeetingGlyph, NoteGlyph, ToGridGlyph, VideoGlyph, WordsGlyph } from "./glyphs";
import { controlWatch, useControl } from "./control";
import { ControlPane } from "./ControlPane";
import { useGridSync } from "./gridSync";
import { LiveNotes, SureButton } from "./LiveTake";
import { PageStage } from "./RecorderHost";
import { boardShown, clearLanded, useLanded, useLive } from "./session";
import { captureShell, dragClipOut, onShell, setHotkey, showClipboardWindow, startCapture, type ShellInfo } from "./shell";
import { filesOf, getClips, removeClips, useClips, usePartUrl } from "./store";
import { TalkView } from "./TalkView";
import { grabWithPicker, keepFiles, keepPicture } from "./take";
import { ShibaRoom } from "../today/ShibaRoom";
import { AgentGlyph, CloseGlyph, MicGlyph, PenGlyph, PlayGlyph, SendGlyph } from "../shell/glyphs";
import { SendRail, useReach } from "../send/SendRail";
import { useAsked } from "../screens/ask";
import { ScreenGlyph, ScreensPane, useRoomScreens } from "../screens/ScreensPane";
import { ReceivedList } from "../send/Received";
import { useSend } from "../send/store";

/** this shell's answers about captures, kept current when the tray's menu changes them */
export function useCaptureShell(): ShellInfo | null {
  const [info, setInfo] = useState<ShellInfo | null>(null);
  useEffect(() => {
    let off = () => {};
    let gone = false;
    const ask = (fresh: boolean) => void captureShell(fresh).then((s) => !gone && setInfo(s));
    ask(false);
    void onShell("capture-shell", () => ask(true)).then((stop) => (gone ? stop() : (off = stop)));
    return () => {
      gone = true;
      off();
    };
  }, []);
  return info;
}

/** files for the browser's own drag, read ahead: a drag can't wait for them */
const ready = new Map<string, File[]>();
const warm = (clip: Clip) => void filesOf(clip, hasWords(clip)).then((f) => ready.set(clip.id, f));

/** a clip is being pulled off this board: let go on it again, it isn't something new */
let pulling = false;

/** what every clip on the board can do: be pressed open, and be pulled off it to where it is wanted */
function useClipDrag(clip: Clip, native: boolean, onError: (text: string) => void) {
  const press = useRef<{ x: number; y: number; out: boolean } | null>(null);
  const [state, setState] = useState<"" | "out" | "landed">("");
  const go = () => {
    pulling = true;
    setState("out");
  };
  const back = (landed: boolean) => {
    pulling = false;
    press.current = null;
    setState(landed ? "landed" : "");
  };
  useEffect(() => {
    if (state !== "landed") return;
    const t = window.setTimeout(() => setState(""), 1400);
    return () => window.clearTimeout(t);
  }, [state]);
  return {
    is: `${state === "out" ? " is-out" : state === "landed" ? " is-landed" : ""}`,
    landed: state === "landed",
    /** the pointer came up from a pull, not a press */
    pulled: () => !!press.current?.out,
    on: {
      // in a browser the page's own drag carries the files; in the desktop app the system's does (below)
      draggable: !native,
      onPointerEnter: () => !native && warm(clip),
      onFocus: () => !native && warm(clip),
      onDragStart: (e: React.DragEvent) => {
        // a section in this page reads the clip by its id (drop.ts); anything else that takes files gets the files
        e.dataTransfer.setData(CLIP_MIME, clip.id);
        for (const f of ready.get(clip.id) ?? []) e.dataTransfer.items.add(f);
        e.dataTransfer.effectAllowed = "copy";
        // a tick later: Chromium ends a drag whose element is restyled while it is being picked up
        window.setTimeout(go, 0);
      },
      onDragEnd: (e: React.DragEvent) => back(e.dataTransfer.dropEffect !== "none"),
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button === 0 && native) press.current = { x: e.clientX, y: e.clientY, out: false };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const p = press.current;
        if (!p || p.out || Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
        // the button came up where this page couldn't see it: the system had the pointer
        if (!e.buttons) return void (press.current = null);
        p.out = true;
        go();
        void dragClipOut(clip.id, clip.name, hasWords(clip))
          .catch((err) => (onError(String(err)), false))
          .then(back);
      },
      // after a pull it is kept until the pull has ended: the press that comes with this is not one
      onPointerUp: () => {
        if (!press.current?.out) press.current = null;
      },
    },
  };
}

type CardProps = { clip: Clip; native: boolean; onOpen: () => void; onError: (text: string) => void };

function Tags({ clip }: { clip: Clip }) {
  const n = (clip.moments?.length ?? 0) + (clip.note.trim() && clip.kind !== "image" ? 1 : 0);
  return (
    <span className="clip-tags">
      {clip.kind === "video" && (
        <i>
          <PlayGlyph size={12} />
          {clock(clip.ms ?? 0)}
        </i>
      )}
      {clip.voice && clip.kind === "image" && (
        <i>
          <MicGlyph size={12} />
          {clock(clip.voice.ms)}
        </i>
      )}
      {clip.marks.length > 0 && (
        <i>
          <PenGlyph size={12} />
          {clip.marks.length}
        </i>
      )}
      {n > 0 && (
        <i aria-label={`${n} notes`}>
          <NoteGlyph size={12} />
          {n}
        </i>
      )}
      {!!clip.lines?.length && (
        <i aria-label="Has a transcript">
          <WordsGlyph size={12} />
        </i>
      )}
      {clip.grid && (
        <i aria-label={`On ${clip.grid.boardName}`}>
          <ToGridGlyph size={12} />
        </i>
      )}
    </span>
  );
}

/** it was let go somewhere that took it */
export const Landed = () => (
  <span className="clip-landed" role="status" aria-label="Dropped">
    <Tick size={22} />
  </span>
);

function ClipCard({ clip, native, onOpen, onError }: CardProps) {
  const thumb = usePartUrl(clip.id, "thumb");
  // one that has only just come is seen to come
  const [fresh] = useState(() => Date.now() - clip.at < 3000);
  const drag = useClipDrag(clip, native, onError);
  const name = clip.kind === "image" ? clip.name : clipTitle(clip);
  return (
    <div className={`clip${drag.is}${fresh ? " is-fresh" : ""}`} data-clip={clip.id} data-clip-kind={clip.kind} role="listitem" {...drag.on}>
      <button type="button" className="clip-face" onClick={() => !drag.pulled() && onOpen()} aria-label={`Open ${name}`}>
        {thumb ? <img src={thumb} alt="" draggable={false} /> : <span className="clip-blank" />}
        <Tags clip={clip} />
        {drag.landed && <Landed />}
      </button>
      {clip.title && <b className="clip-title">{clip.title}</b>}
      <span className="clip-line" data-tip={clip.name}>
        {clipLine(clip)}
      </span>
      {clip.note.trim() && <span className="clip-note">{clip.note.trim()}</span>}
      {clip.kind === "image" ? (
        <button type="button" className="clip-off" aria-label={`Take ${clip.name} off the clipboard`} data-tip="Take it off the clipboard (its file stays in Screenshots)" onClick={() => void removeClips([clip.id])}>
          <CloseGlyph size={12} />
        </button>
      ) : (
        <SureButton className="clip-off" label={`Take ${name} off the clipboard`} sure="Remove it?" glyph={<CloseGlyph size={12} />} onSure={() => void removeClips([clip.id])} />
      )}
    </div>
  );
}

/** a meeting has no picture: a row, with what it was called, when, and what is in it */
function MeetingRow({ clip, native, onOpen, onError }: CardProps) {
  const drag = useClipDrag(clip, native, onError);
  const first = clip.note.trim() || clip.moments?.[0]?.text || clip.lines?.[0]?.text;
  return (
    <div className={`clip-row${drag.is}`} data-clip={clip.id} data-clip-kind="audio" role="listitem" {...drag.on}>
      <button type="button" onClick={() => !drag.pulled() && onOpen()} aria-label={`Open ${clipTitle(clip)}`}>
        <span className="clip-row-mark">{drag.landed ? <Tick size={18} /> : <MeetingGlyph size={18} />}</span>
        <span className="clip-row-words">
          <b>{clip.title?.trim() || "Meeting"}</b>
          <span className="clip-line">
            {dayTime(clip.at)} · {clock(clip.ms ?? 0)}
          </span>
          {first && <span className="clip-note">{first}</span>}
        </span>
        <Tags clip={clip} />
      </button>
    </div>
  );
}

/** the clip kinds; what other devices sent here (Send, docs/send.md) and the vault (docs/vault.md), where this shell has them */
type Tab = ClipKind | "received" | "vault";
const TABS: Array<{ id: Tab; name: string; glyph: React.ReactNode; empty: string }> = [
  { id: "image", name: "Captures", glyph: <CaptureGlyph size={14} />, empty: "No captures yet. Press Capture, pick from the screen, then mark it up or pull it onto the grid." },
  { id: "video", name: "Recordings", glyph: <VideoGlyph size={14} />, empty: "No recordings yet. Press Record, choose a screen, and talk it through." },
  { id: "audio", name: "Meetings", glyph: <MeetingGlyph size={14} />, empty: "No meetings yet. Press Meeting when one starts: it keeps your notes and writes down what is said." },
  { id: "received", name: "Received", glyph: <DownloadGlyph size={14} />, empty: "" },
  { id: "vault", name: "Vault", glyph: <VaultGlyph size={14} />, empty: "" },
];
const TAB_KEY = "foundation.clipboard.tab";
const savedTab = (): Tab => {
  try {
    return TABS.find((t) => t.id === localStorage.getItem(TAB_KEY))?.id ?? "image";
  } catch {
    return "image";
  }
};

/** what is unfolded under the bar */
type Open = "options" | "screens" | "send" | "control" | null;
const OPEN_KEY = "foundation.clipboard.options";
const savedOpen = (): Open => {
  try {
    return localStorage.getItem(OPEN_KEY) === "1" ? "options" : null;
  } catch {
    return null;
  }
};

/** a mark at the bar's right end, and what it unfolds. Something held over it opens it, to be dropped inside */
function Beside({ id, name, tip, open, onOpen, glyph, count = 0, className = "" }: { id: string; name: string; tip: string; open: boolean; onOpen: (open: boolean) => void; glyph: React.ReactNode; count?: number; className?: string }) {
  const held = useRef(0);
  const leave = () => {
    window.clearTimeout(held.current);
    held.current = 0;
  };
  useEffect(() => leave, []);
  return (
    <button
      type="button"
      className={`cb-round cb-beside${open ? " is-on" : ""}${className}`}
      aria-expanded={open}
      aria-controls={id}
      aria-label={name}
      data-tip={tip}
      onClick={() => onOpen(!open)}
      onDragEnter={() => {
        if (!open && !held.current) held.current = window.setTimeout(() => onOpen(true), 260);
      }}
      onDragLeave={leave}
      onDrop={leave}
    >
      {glyph}
      {count > 0 && <i>{count}</i>}
    </button>
  );
}

/** pictures dropped on the board, or pasted on it, are kept; where one is held over it, it says so */
function useBringIn(host: React.RefObject<HTMLElement | null>, alone: boolean, onKept: () => void, onSaid: (text: string) => void) {
  const [over, setOver] = useState(false);
  const still = useRef(0);
  const keep = async (brought: Brought) => {
    // a clip let go on the board it came from, or on this one in the other window
    const mine = new Set(getClips().map((c) => c.name));
    if (pulling || brought.files.some((f) => mine.has(f.name))) return;
    try {
      const files = await pictures(brought);
      if (!files.length) return;
      const { kept, refused } = await keepFiles(files);
      if (kept) onKept();
      if (refused) onSaid(kept ? `${refused === 1 ? "One of them isn't a picture" : `${refused} of them aren't pictures`}, so only the rest were kept.` : "Only pictures are kept here. To send a file, open Send and drop it on a device.");
    } catch (e) {
      onSaid((e as Error).message);
    }
  };
  const latest = useRef(keep);
  latest.current = keep;
  // a paste goes to what has the keyboard: the tray's window is all clipboard, the pane only where it was pressed
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const at = e.target as HTMLElement | null;
      if (!e.clipboardData || at?.closest?.("input, textarea, [contenteditable=true]") || !(alone || host.current?.contains(document.activeElement))) return;
      const brought = readBrought(e.clipboardData);
      if (!brought.files.length && !brought.src) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void latest.current(brought);
    };
    window.addEventListener("paste", paste, true);
    return () => window.removeEventListener("paste", paste, true);
  }, [host, alone]);
  useEffect(() => () => window.clearTimeout(still.current), []);
  return {
    over,
    on: {
      onDragOver: (e: React.DragEvent) => {
        if (e.defaultPrevented || pulling || !mayBring(e.dataTransfer.types)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
        // a drag that leaves the window says so to nobody: it is over while it goes on saying it is
        window.clearTimeout(still.current);
        still.current = window.setTimeout(() => setOver(false), 220);
      },
      onDrop: (e: React.DragEvent) => {
        setOver(false);
        if (e.defaultPrevented) return;
        e.preventDefault();
        if (!pulling && mayBring(e.dataTransfer.types)) void keep(readBrought(e.dataTransfer));
      },
    },
  };
}

/** Today's room behind the glass, drawn small and slowly: it listens while a recording does */
function Room() {
  const live = useLive();
  const heard = useRef(0);
  heard.current = Math.max(live?.me ?? 0, live?.others ?? 0);
  return (
    <div className="cb-room" aria-hidden>
      <ShibaRoom mood={live?.phase === "recording" ? "listening" : "idle"} maxFps={12} resolution={0.25} levels={() => ({ level: heard.current, low: heard.current, mid: heard.current, high: heard.current })} />
    </div>
  );
}

/** Foundation's main window shows other people's grids, chat and pages, so the vault isn't given to it */
function VaultElsewhere() {
  return (
    <div className="cb-empty">
      <span>
        <VaultGlyph size={14} />
      </span>
      <p>The vault opens in the clipboard's own window, apart from grids and chat.</p>
      <button type="button" className="cb-act is-main" onClick={() => void showClipboardWindow(true, "vault")}>
        Open the vault
      </button>
    </div>
  );
}

export function ClipBoard({ head, area = true, alone = false, vault, address }: { /** the window's or the pane's own first row, standing in the same room */ head?: React.ReactNode; /** a part of the screen can be pulled in this window */ area?: boolean; /** this window is all clipboard: a paste anywhere in it is for it */ alone?: boolean; /** the vault, in the window that is given it; elsewhere its tab opens that window */ vault?: VaultDoor; address?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(true);
  const clips = useClips();
  const live = useLive();
  const landed = useLanded();
  const shell = useCaptureShell();
  const native = !!shell?.native;
  const pullsFiles = native || !!shell?.drag;
  const [choices, choose] = useChoices();
  const [chosen, setTabState] = useState<Tab>(savedTab);
  const [open, setOpen] = useState<string | null>(null);
  const [unfolded, setUnfolded] = useState<Open>(savedOpen);
  const [grab, setGrab] = useState<{ info: FrameInfo; frame: HTMLCanvasElement } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const send = useSend();
  const reach = useReach();
  const room = useRoomScreens(shown && !live && !shell?.carried, unfolded === "screens");
  const controls = !!shell?.control?.length;
  const control = useControl(controls);
  // told the moment it is put away, not when it has folded: what Control says next comes up over the taskbar
  const reading = controls && unfolded === "control" && !live;
  useEffect(() => {
    if (!reading) return;
    void controlWatch(true);
    return () => void controlWatch(false);
  }, [reading]);
  const tabs = TABS.filter((t) => (t.id === "received" ? send.available : t.id === "vault" ? !!shell?.vault : true));
  // Received or Vault was chosen in the desktop app; in a browser tab they aren't there
  const tab: Tab = tabs.some((t) => t.id === chosen) ? chosen : "image";
  useGridSync();

  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* a private window forgets it */
    }
  };

  const unfold = useCallback((next: Open) => {
    setUnfolded(next);
    try {
      localStorage.setItem(OPEN_KEY, next === "options" ? "1" : "0");
    } catch {
      /* a private window forgets it */
    }
  }, []);
  /** a clip is opened: what was unfolded gives its height to it */
  const openClip = (id: string) => {
    setSaid(null);
    setUnfolded(null);
    setOpen(id);
  };
  // a grid's own menu asked for the room's screens (screens/ask.ts)
  const asked = useAsked();
  useEffect(() => void (asked && (setOpen(null), setUnfolded("screens"))), [asked]);

  const bring = useBringIn(host, alone, () => (setOpen(null), setTab("image")), setSaid);
  const counted = (t: Tab) => (t === "received" ? send.transfers.filter((x) => x.direction === "in" && x.state === "done").length : clips.filter((c) => c.kind === t).length);

  useEffect(() => {
    // Switching tools hides the pane but leaves its children mounted.
    const pane = host.current?.closest<HTMLElement>("[data-tool-body]");
    if (!pane) return;
    const observer = new MutationObserver(() => setShown(!pane.hidden));
    setShown(!pane.hidden);
    observer.observe(pane, { attributes: true, attributeFilter: ["hidden"] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => (shown ? boardShown() : undefined), [shown]);

  useEffect(() => {
    let off = () => {};
    let gone = false;
    void onShell<string>("capture-error", setSaid).then((stop) => (gone ? stop() : (off = stop)));
    return () => {
      gone = true;
      off();
    };
  }, []);

  // the main window's Vault tab opens this one on it, and what Control says opens it on Control
  useEffect(() => {
    let off = () => {};
    let gone = false;
    void onShell<string>("clipboard-tab", (t) => {
      if (t === "control") return void (setOpen(null), setUnfolded("control"));
      if (vault && t === "vault") (setOpen(null), setTab("vault"));
    }).then((stop) => (gone ? stop() : (off = stop)));
    return () => {
      gone = true;
      off();
    };
  }, [vault]);

  // a recording that landed opens, in its own tab; one that failed says why
  const seen = useRef(landed?.at);
  useEffect(() => {
    if (!landed || landed.at === seen.current) return;
    seen.current = landed.at;
    setSaid(landed.said);
    setTab(landed.kind);
    setUnfolded(null);
    setOpen(landed.id);
  }, [landed]);

  // what was said about the last thing is over once the next begins
  useEffect(() => void (live && setSaid(null)), [!live]); // eslint-disable-line react-hooks/exhaustive-deps

  const canAsk = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
  const capture = async () => {
    setSaid(null);
    setTab("image");
    if (native) return void startCapture().catch((e) => setSaid(String(e)));
    try {
      const { info, frame: picture } = await grabWithPicker();
      const frame = document.createElement("canvas");
      frame.width = picture.width;
      frame.height = picture.height;
      frame.getContext("2d")!.drawImage(picture, 0, 0);
      picture.close();
      setGrab({ info, frame });
    } catch (e) {
      // closing the picker is an answer, not a failure
      if ((e as { name?: string }).name !== "NotAllowedError") setSaid(`The screen couldn't be read: ${(e as Error).message}`);
    }
  };

  const at = live ? undefined : clips.find((c) => c.id === open);
  const here = clips.filter((c) => c.kind === tab);
  const now = tabs.find((t) => t.id === tab) ?? TABS[0];
  const back = () => setOpen(null);

  return (
    <div ref={host} className={`clipboard-board f-room${bring.over ? " is-over" : ""}`} data-clipboard data-clipboard-tab={tab} {...bring.on}>
      {shown && <Room />}
      {head}
      <div className="cb-top">
        <Deck
          shown={shown}
          native={native}
          open={unfolded === "options"}
          aside={!!at}
          onOpen={(on) => unfold(on ? "options" : null)}
          canCapture={native || canAsk}
          hotkey={!!shell?.hotkey}
          area={area}
          choices={choices}
          choose={choose}
          onCapture={() => void capture()}
          beside={
            <>
              {controls && <Beside id="cb-control" name="Control" tip={control[0]?.asks ? "Control is asking you something" : control[0]?.state === "running" ? "Control is working. What it is doing" : "Control: have something done on this computer"} glyph={<AgentGlyph />} className={control[0]?.state === "running" ? " is-working" : ""} open={unfolded === "control"} onOpen={(on) => unfold(on ? "control" : null)} />}
              {!shell?.carried && (
              <>
                {room.screens && <Beside id="cb-screens" name="Screens" tip="Put a grid on a screen in the room" glyph={<ScreenGlyph />} count={room.showing} open={unfolded === "screens"} onOpen={(on) => unfold(on ? "screens" : null)} />}
                {send.available && (
                  <Beside id="cb-send" name="Send to a device" tip={reach.receiving ? "Send to a device, or find one. Others can send to this one" : "Send to a device, or find one"} glyph={<SendGlyph />} count={reach.ready} className={`${reach.receiving ? " is-receiving" : ""}${reach.busy ? " is-busy" : ""}`} open={unfolded === "send"} onOpen={(on) => unfold(on ? "send" : null)} />
                )}
              </>
              )}
            </>
          }
        >
          {controls && (
            <Drawer id="cb-control" open={unfolded === "control"}>
              <ControlPane runs={control} minds={shell!.control!} onAway={() => unfold(null)} />
            </Drawer>
          )}
          {!shell?.carried && (
            <>
              <Drawer id="cb-screens" open={unfolded === "screens"}>
                <ScreensPane {...room} />
              </Drawer>
              <Drawer id="cb-send" open={unfolded === "send"}>
                <SendRail />
              </Drawer>
            </>
          )}
        </Deck>
      </div>
      {said && (
        <p className="cb-said cb-notice" role="alert">
          <span>{said}</span>
          <button type="button" className="cb-x" aria-label="Dismiss" onClick={() => (setSaid(null), clearLanded())}>
            <CloseGlyph size={12} />
          </button>
        </p>
      )}
      {live ? (
        <div className="cb-scroll">{(live.phase === "recording" || live.phase === "paused") && <LiveNotes live={live} />}</div>
      ) : at ? (
        at.kind === "image" ? <ClipEditor key={at.id} clip={at} onBack={back} /> : <TalkView key={at.id} clip={at} onBack={back} onSaid={setSaid} />
      ) : (
        <>
          <Tabs tabs={tabs.map((t) => ({ ...t, count: counted(t.id) }))} picked={tab} onPick={setTab} />
          {tab === "vault" ? (
            <div className="cb-vault" role="tabpanel" id="cb-tabpanel" aria-labelledby="cb-tab-vault">
              {vault ? <VaultRoom door={vault} address={address} /> : <VaultElsewhere />}
            </div>
          ) : (
          <div className="cb-scroll" role="tabpanel" id="cb-tabpanel" aria-labelledby={`cb-tab-${tab}`} key={tab}>
            {tab === "image" && shell && !shell.hotkey && shell.native && (
              <div className="cb-offer">
                <span>
                  Use <kbd>Win</kbd> <kbd>Shift</kbd> <kbd>S</kbd> for this, in place of the Snipping Tool?
                </span>
                <button type="button" className="cb-act" onClick={() => void setHotkey(true)}>
                  Use it
                </button>
              </div>
            )}
            {tab === "received" ? (
              <ReceivedList />
            ) : here.length === 0 ? (
              <div className="cb-empty">
                <span>{now.glyph}</span>
                <p>{now.empty}</p>
              </div>
            ) : (
              <div className={tab === "audio" ? "cb-rows" : "cb-clips"} role="list" aria-label={now.name}>
                {here.map((c) => {
                  const props = { clip: c, native: pullsFiles, onOpen: () => openClip(c.id), onError: setSaid };
                  return tab === "audio" ? <MeetingRow key={c.id} {...props} /> : <ClipCard key={c.id} {...props} />;
                })}
              </div>
            )}
            {shell?.screenshots && here.length > 0 && tab !== "audio" && (
              <p className="cb-where" data-tip={shell.screenshots}>
                <FolderGlyph size={12} />
                Kept in Screenshots
              </p>
            )}
          </div>
          )}
        </>
      )}
      {bring.over && <Well glyph={<CaptureGlyph size={22} />} />}
      {grab && <PageStage frame={grab.frame} info={grab.info} onPick={(p) => void keepPicture(grab.info, grab.frame, p).finally(() => setGrab(null))} onCancel={() => setGrab(null)} />}
    </div>
  );
}
