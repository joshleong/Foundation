/**
 * The composer: a field that grows (to 40 % of the view), markdown with a small toolbar, `@` people and
 * agents (and @channel, @here), `#` channels, `:` emoji; files pasted, dropped or picked, uploaded at once
 * into the archive (`board=chat`) and shown as chips with their progress (pictures as thumbnails), each
 * removable before sending. Enter sends, Shift+Enter breaks the line, ↑ in an empty field edits my last
 * message. What's typed is kept per channel (and thread) on this device until it's sent. A card put down on the
 * conversation waits as a chip drawn as the card in small (chat/CardCopy.tsx), sent by the person's own press.
 */

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { AnimatePresence, motion } from "motion/react";
import { chatListenerQuestion, chatMentionHandles, type ChatAgentRef, type ChatCardShare, type ChatChannelView, type ChatParty } from "@foundation/protocol";
import { getObject } from "../state/store";
import { activeBoard } from "../sync/board";
import { CardCopy } from "./CardCopy";
import { cardCopyOf } from "./cardPreview";
import type { ApiError, UploadedFile } from "../lib/api";
import { chatUpload } from "./chatFiles";
import { everyoneAsk } from "./notifyLogic";
import "./bell.css";
import { keys } from "../lib/keys";
import { toast } from "../state/ui";
import { PartyAvatar } from "./Avatar";
import { EmojiPicker } from "./EmojiPicker";
import { AttachFrom } from "./AttachFrom";
import { emojiByName, matchEmoji, shortcodeAt } from "./emoji";
import { emojiSetNow, emojiTone, emojiUses, loadEmojiSet, noteUse, useEmojiSet } from "./emojiUse";
import { companyEmojiNow, loadCompanyEmoji, offered, useCompanyEmoji } from "./companyEmoji";
import { searchCompanyEmoji } from "./companyEmojiText";
import { EmojiMark } from "./EmojiMark";
import { ChatImage } from "./chatFiles";
import { GifImage } from "./Gif";
import { GifShelf } from "./GifShelf";
import { gifsHere } from "./gifs";
import { isGif } from "./serverLogic";
import { FLOWFORM } from "../backend/line";
import { applyCompletion, applyFormat, bytes, findTrigger, matchChannels, matchMentions, draftKey, readDraft, writeDraft, type Format, type MentionOption, type Trigger } from "./logic";
import { CHAT_DROP, type ChatDropItem, type ChatPlace } from "./chatDrop";
import { CHAT_SERVER } from "./server";
import { fetchFile, SERVER } from "../lib/api";
import { IconClip, IconCode, IconHash, IconLink, IconList, IconLock, IconQuote, IconReact, IconSend } from "./Icons";

export interface ComposerHandle {
  addFiles(files: File[]): void;
  focus(): void;
}

export interface SentFile {
  id: string;
  name: string;
  mime: string;
  size: number;
}

export interface ComposerProps {
  /** the channel (and thread) this composer writes to: its draft is kept under it */
  channel: string;
  root?: string | null;
  placeholder: string;
  people: ChatParty[];
  agents: ChatAgentRef[];
  channels: ChatChannelView[];
  meId?: string;
  /** `place`: a card from the grid put down on the conversation (chat/chatDrop.ts), sent as a link to it */
  onSend(text: string, files: SentFile[], place?: ChatPlace, listener?: ChatAgentRef): void;
  listener?: ChatAgentRef;
  onTyping?(): void;
  /** ↑ in an empty field: edit my last message (true when there was one) */
  onEditLast?(): boolean;
  upload?: (file: File, onProgress: (f: number) => void, stop?: AbortSignal) => Promise<UploadedFile>;
  /** files can't be sent here (a chat server that doesn't take them): the attach buttons are left out, and a drop or a paste says this */
  noFiles?: string;
  /** no attaching from Vision or this computer's approved folders (those land in Foundation's archive, which a chat server of its own can't read) */
  noAttachFrom?: boolean;
  /** where this writes, for @channel and @here: over a few members, sending asks first */
  audience?: Pick<ChatChannelView, "kind" | "memberCount">;
  /** why it can't send (archived, a viewer…): the field says so instead */
  disabled?: string;
  /** a fixture's text (the design page) */
  initial?: string;
  initialChips?: Chip[];
  /** the design page: a card already put down, with the copy to draw for it */
  initialPlace?: { place: ChatPlace; card?: ChatCardShare };
  autoFocus?: boolean;
  compact?: boolean;
  ref?: Ref<ComposerHandle>;
}

export interface Chip {
  key: string;
  name: string;
  size: number;
  mime: string;
  progress: number;
  /** the archive file, once it's there */
  id?: string;
  error?: string;
  thumb?: string;
  /** cuts the upload off, while there is one */
  stop?: AbortController;
  /** what to send again, when it failed for a reason another try may not meet */
  again?: File;
}

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

let chipN = 0;

export function Composer(p: ComposerProps) {
  const scope = FLOWFORM ? p.channel : JSON.stringify([CHAT_SERVER || SERVER, p.meId, p.channel]);
  const [text, showText] = useState(() => p.initial ?? readDraft(storage(), scope, p.root));
  const setText = (value: string) => {
    showText(value);
    if (!FLOWFORM && p.initial === undefined && p.meId) writeDraft(storage(), scope, value, p.root);
  };
  const [chips, setChips] = useState<Chip[]>(p.initialChips ?? []);
  /** a card from the grid, to be sent as a link to it (one at a time) */
  const [place, setPlace] = useState<ChatPlace | null>(p.initialPlace?.place ?? null);
  // what the card is, drawn from the open grid (the copy the message keeps is the server's, taken when it is sent)
  const preview = useMemo((): ChatCardShare | null => {
    if (!place?.object) return null;
    if (p.initialPlace && p.initialPlace.place.object === place.object) return p.initialPlace.card ?? null;
    const b = activeBoard();
    const o = b && b.boardId === place.board ? getObject(place.object) : null;
    return o ? cardCopyOf(o, b!.doc) : null;
  }, [place, p.initialPlace]);
  const root = useRef<HTMLDivElement>(null);
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  const [pick, setPick] = useState(0);
  /** the button the emoji picker hangs from, while it is open */
  const [emoji, setEmoji] = useState<HTMLElement | null>(null);
  /** the button the GIF shelf hangs from, while it is open */
  const [gifs, setGifs] = useState<HTMLElement | null>(null);
  const [drag, setDrag] = useState(false);
  const [from, setFrom] = useState(false);
  /** @channel or @here in a big channel: asked once before it goes */
  const [ask, setAsk] = useState<{ word: string; people: number } | null>(null);
  const [skipAgent, setSkipAgent] = useState(false);
  useEffect(() => setSkipAgent(false), [p.channel, p.listener?.name]);
  const field = useRef<HTMLTextAreaElement>(null);
  const filePick = useRef<HTMLInputElement>(null);
  const draftFor = useRef({ scope, root: p.root });

  // a new channel: its own draft
  useEffect(() => {
    if (draftFor.current.scope === scope && draftFor.current.root === p.root) return;
    draftFor.current = { scope, root: p.root };
    showText(readDraft(storage(), scope, p.root));
    setChips([]);
    setPlace(null);
    setTrigger(null);
    setAsk(null);
    if (p.autoFocus !== false) requestAnimationFrame(() => field.current?.focus());
  }, [scope, p.root, p.autoFocus]);

  // A second window may change the draft or send it. Only a local edit writes it back.
  useEffect(() => {
    if (p.initial !== undefined || !p.meId || FLOWFORM) return;
    const key = draftKey(scope, p.root);
    const sync = (e: StorageEvent) => {
      if (e.key === key) showText(readDraft(storage(), scope, p.root));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [scope, p.root, p.meId, p.initial]);

  useEffect(() => {
    if (!FLOWFORM || p.initial !== undefined) return;
    const t = setTimeout(() => writeDraft(storage(), draftFor.current.scope, text, draftFor.current.root), 250);
    return () => clearTimeout(t);
  }, [text, p.initial]);

  // the field grows with what's in it
  useEffect(() => {
    const t = field.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(Math.max(window.innerHeight * 0.4, 120), t.scrollHeight)}px`;
  }, [text]);

  useEffect(() => {
    if (p.autoFocus) field.current?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addFiles = (files: File[]) => {
    if (!files.length) return;
    if (p.noFiles) return toast(p.noFiles);
    // to whichever server ChatForm is on, with that server's own sign-in (chat/chatFiles.tsx)
    const up = p.upload ?? chatUpload;
    for (const f of files) {
      const key = `c${++chipN}`;
      const thumb = f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined;
      setChips((cs) => [...cs, { key, name: f.name || "pasted", size: f.size, mime: f.type || "application/octet-stream", progress: 0, thumb }]);
      send(key, f, up);
    }
    field.current?.focus();
  };
  const send = (key: string, f: File, up: NonNullable<ComposerProps["upload"]>) => {
    const stop = new AbortController();
    const change = (to: (c: Chip) => Chip) => setChips((cs) => cs.map((c) => (c.key === key ? to(c) : c)));
    change((c) => ({ ...c, stop, progress: 0, error: undefined, again: undefined }));
    up(f, (x) => change((c) => ({ ...c, progress: x })), stop.signal)
      .then((u) => change((c) => ({ ...c, id: u.id, progress: 1, mime: u.mime || c.mime, size: u.size || c.size, name: u.name || c.name, stop: undefined })))
      // a file that is too big stays too big: another try is offered only for the rest
      .catch((e: Error) => change((c) => ({ ...c, error: e.message, stop: undefined, again: !FLOWFORM && (e as ApiError).status !== 413 ? f : undefined })));
  };

  // a file already in the archive (from Vision, from an approved place): a chip that's ready
  const addUploaded = (u: UploadedFile) => {
    setChips((cs) => [...cs, { key: `c${++chipN}`, name: u.name, size: u.size, mime: u.mime || "application/octet-stream", progress: 1, id: u.id }]);
    field.current?.focus();
  };

  useImperativeHandle(p.ref, () => ({ addFiles, focus: () => field.current?.focus() }));

  // something from the grid put down on this conversation (chat/chatDrop.ts): a picture comes as itself, a card as a
  // link to it, words as words. It's a draft: nothing goes until the person sends it
  const take = useRef<(items: ChatDropItem[]) => void>(() => {});
  take.current = (items) => {
    if (p.disabled) return toast(p.disabled);
    for (const it of items) {
      if (it.kind === "text") insert((text && !/\s$/.test(text) ? " " : "") + it.text);
      else if (it.kind === "place") setPlace(it.place);
      else if (p.noFiles) {
        if (it.place) setPlace(it.place);
      } else {
        void fetchFile(it.src)
          .then(async (res) => {
            if (!res.ok) throw new Error(`${res.status}`);
            const blob = await res.blob();
            addFiles([new File([blob], it.name, { type: blob.type || "application/octet-stream" })]);
          })
          .catch(() => (it.place ? setPlace(it.place) : toast(`${it.name} couldn't be read`, "bad")));
      }
    }
    field.current?.focus();
  };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const on = (e: Event) => take.current((e as CustomEvent<ChatDropItem[]>).detail ?? []);
    el.addEventListener(CHAT_DROP, on);
    return () => el.removeEventListener(CHAT_DROP, on);
  }, []);

  // every emoji, once a `:` asks for one (the Flowform line keeps its small set)
  const naming = trigger?.kind === ":";
  const set = useEmojiSet(!FLOWFORM && naming);
  const own = useCompanyEmoji();
  useEffect(() => {
    if (naming) void loadCompanyEmoji().catch(() => {});
  }, [naming]);
  const options = useMemo((): Array<{ key: string; label: string; detail?: string; insert: string; lead: React.ReactNode }> => {
    if (!trigger) return [];
    if (trigger.kind === "@")
      return matchMentions(trigger.query, p.people, p.agents, p.meId).map((o: MentionOption) => ({
        key: `${o.kind}:${o.id}`,
        label: o.name,
        detail: o.kind === "person" ? `@${o.handle}` : o.detail,
        insert: `@${o.handle}`,
        lead: o.kind === "special" ? <span className="chat-ac-glyph">@</span> : <PartyAvatar party={{ kind: o.kind === "agent" ? "agent" : "person", id: o.id, name: o.name, color: o.color }} size={20} />,
      }));
    if (trigger.kind === "#")
      return matchChannels(trigger.query, p.channels).map((c) => ({ key: c.id, label: c.name, detail: c.purpose || undefined, insert: `#${c.name}`, lead: <span className="chat-ac-glyph">{c.kind === "private" ? <IconLock /> : <IconHash />}</span> }));
    if (set) {
      const marks = set.searchEmoji(trigger.query, { uses: emojiUses(), from: set.drawnHere().all, limit: 8 }).map((e) => ({ name: `:${e.names[0]}:`, insert: set.withTone(e, emojiTone()) }));
      // the company's own first, but for a character named exactly that
      const ours = searchCompanyEmoji(trigger.query, offered(own), 4).map((e) => ({ name: `:${e.name}:`, insert: `:${e.name}:` }));
      const exact = marks[0]?.name === `:${trigger.query.toLowerCase()}:` ? marks.splice(0, 1) : [];
      return [...exact, ...ours, ...marks].slice(0, 8).map((x) => ({ key: x.insert, label: x.name, insert: x.insert, lead: <span className="chat-ac-emoji"><EmojiMark emoji={x.insert} /></span> }));
    }
    return matchEmoji(trigger.query).map((e) => ({ key: e.char, label: `:${e.names[0]}:`, insert: e.char, lead: <span className="chat-ac-emoji">{e.char}</span> }));
  }, [trigger, p.people, p.agents, p.channels, p.meId, set, own]);
  // another question: its first answer is the marked one
  useEffect(() => setPick(0), [trigger?.kind, trigger?.query, set]);

  const look = (t: HTMLTextAreaElement) => {
    const tr = t.selectionStart === t.selectionEnd ? findTrigger(t.value, t.selectionStart) : null;
    setTrigger((was) => (was?.kind === tr?.kind && was?.query === tr?.query && was?.start === tr?.start ? was : tr));
    if (!tr) setPick(0);
  };

  const complete = (i: number) => {
    const t = field.current;
    const o = options[i];
    if (!t || !trigger || !o) return;
    const next = applyCompletion(t.value, trigger, o.insert, t.selectionStart);
    if (trigger.kind === ":" && !FLOWFORM) noteUse(o.insert);
    setText(next.text);
    setTrigger(null);
    requestAnimationFrame(() => {
      t.focus();
      t.setSelectionRange(next.caret, next.caret);
    });
  };

  /** the `:name:` whose second colon was just typed, as its emoji (chat/emoji.ts `shortcodeAt` says which count) */
  const closeName = (t: HTMLTextAreaElement): boolean => {
    const caret = t.selectionStart;
    const m = shortcodeAt(t.value.slice(0, caret), (name) => {
      // the company's own stays its name: the message draws it
      if (companyEmojiNow().get(name)?.archivedAt === null) return null;
      const s = emojiSetNow();
      const e = s?.byName(name);
      return e ? s!.withTone(e, emojiTone()) : (emojiByName(name)?.char ?? null);
    });
    if (!m) return false;
    const at = caret - m.length;
    noteUse(m.char);
    setText(t.value.slice(0, at) + m.char + t.value.slice(caret));
    setTrigger(null);
    requestAnimationFrame(() => t.setSelectionRange(at + m.char.length, at + m.char.length));
    return true;
  };

  const format = (f: Format) => {
    const t = field.current;
    if (!t) return;
    const next = applyFormat(t.value, t.selectionStart, t.selectionEnd, f);
    setText(next.text);
    requestAnimationFrame(() => {
      t.focus();
      t.setSelectionRange(next.start, next.end);
    });
  };

  const insert = (s: string) => {
    const t = field.current;
    if (!t) return setText(text + s);
    const a = t.selectionStart, b = t.selectionEnd;
    const next = t.value.slice(0, a) + s + t.value.slice(b);
    setText(next);
    requestAnimationFrame(() => {
      t.focus();
      t.setSelectionRange(a + s.length, a + s.length);
    });
  };

  const busy = chips.some((c) => !c.id && !c.error);
  const ready = chips.filter((c) => c.id);
  const can = !p.disabled && !busy && (text.trim().length > 0 || ready.length > 0 || place !== null);
  const listener = !p.disabled && !p.root && !place ? p.listener : undefined;
  const question = listener && chatListenerQuestion(text);
  const asking = question && !skipAgent ? listener : undefined;

  const sendNow = (sure = false) => {
    if (!can) return;
    const everyone = sure ? null : everyoneAsk(text, p.audience, chatMentionHandles);
    if (everyone) return setAsk(everyone);
    setAsk(null);
    p.onSend(
      text.trim(),
      ready.map((c) => ({ id: c.id!, name: c.name, mime: c.mime, size: c.size })),
      place ?? undefined,
      asking,
    );
    setSkipAgent(false);
    chips.forEach((c) => c.thumb && URL.revokeObjectURL(c.thumb));
    setText("");
    setChips([]);
    setPlace(null);
    setTrigger(null);
    if (FLOWFORM) writeDraft(storage(), p.channel, "", p.root);
  };

  return (
    <div
      ref={root}
      className={`chat-compose${drag ? " is-drop" : ""}${p.disabled ? " is-disabled" : ""}${p.compact ? " is-compact" : ""}`}
      onDragOver={(e) => {
        if (p.disabled || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (p.disabled || !e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        setDrag(false);
        addFiles([...e.dataTransfer.files]);
      }}
      data-chat-composer={p.root ? "thread" : "channel"}
    >
      <AnimatePresence>
        {trigger && options.length > 0 && (
          <motion.div
            id={`chat-ac-${p.root ? "thread" : "channel"}`}
            className="chat-ac"
            role="listbox"
            aria-label={trigger.kind === "@" ? "People and agents" : trigger.kind === "#" ? "Channels" : "Emoji"}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 2 }}
            transition={{ type: "spring", stiffness: 520, damping: 40 }}
          >
            <div className="chat-ac-head">{trigger.kind === "@" ? "People and agents" : trigger.kind === "#" ? "Channels" : "Emoji"}</div>
            {options.map((o, i) => (
              <button
                key={o.key}
                id={`chat-ac-${p.root ? "thread" : "channel"}-${i}`}
                type="button"
                role="option"
                aria-selected={i === pick}
                className={`chat-ac-row${i === pick ? " is-on" : ""}`}
                onMouseEnter={() => setPick(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  complete(i);
                }}
              >
                {o.lead}
                <span className="chat-ac-label">{o.label}</span>
                {o.detail && <span className={`chat-ac-detail${o.detail === "Agent" ? " is-agent" : ""}`}>{o.detail}</span>}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {ask && (
        <div className="chat-confirm chat-everyone-ask" role="alertdialog" aria-label={`Send to everyone in this channel`} data-everyone-ask>
          <span>
            {ask.word} tells all {ask.people} people in this channel. Send it?
          </span>
          <button type="button" className="chat-confirm-yes is-send" onClick={() => sendNow(true)}>
            Send to everyone
          </button>
          <button
            type="button"
            className="chat-confirm-no"
            onClick={() => {
              setAsk(null);
              field.current?.focus();
            }}
          >
            Keep editing
          </button>
        </div>
      )}
      {place && (
        <div className="chat-chips">
          <div className={`chat-chip is-done is-place${preview ? " has-copy" : ""}`} data-chip-place={place.object ?? place.board}>
            {preview ? (
              <CardCopy card={preview} place={place} compact />
            ) : (
              <>
                <span className="chat-chip-thumb is-file" aria-hidden>
                  <PlaceGlyph />
                </span>
                <span className="chat-chip-text">
                  <span className="chat-chip-name" title={place.label}>{place.label}</span>
                  <span className="chat-chip-meta">{place.boardName ? `On ${place.boardName}` : "A card on the grid"}</span>
                </span>
              </>
            )}
            <button type="button" className="chat-chip-x" onClick={() => setPlace(null)} aria-label={`Remove the link to ${place.label}`} data-tip="Remove">
              ✕
            </button>
          </div>
        </div>
      )}
      {chips.length > 0 && (
        <div className="chat-chips">
          {chips.map((c) => (
            <div key={c.key} className={`chat-chip${c.error ? ` is-bad${FLOWFORM ? "" : " is-told"}` : ""}${c.id ? " is-done" : ""}`} data-chip={c.name}>
              {c.thumb ? (
                <img className="chat-chip-thumb" src={c.thumb} alt="" />
              ) : c.id && c.mime.startsWith("image/") && !FLOWFORM ? (
                <span className="chat-chip-thumb">{isGif(c) ? <GifImage src={`/files/${c.id}`} alt="" runs={false} fit="cover" /> : <ChatImage src={`/files/${c.id}`} alt="" tier={256} fit="cover" />}</span>
              ) : <span className="chat-chip-thumb is-file">{c.name.split(".").pop()?.toUpperCase().slice(0, 4)}</span>}
              <span className="chat-chip-text">
                <span className="chat-chip-name" title={c.name}>{c.name}</span>
                <span className="chat-chip-meta" role={c.error ? "alert" : undefined} title={c.error || undefined}>
                  {c.error ? c.error : c.id ? bytes(c.size) : `${Math.round(c.progress * 100)} %`}
                </span>
              </span>
              {c.again && (
                <button type="button" className="f-pill" onClick={() => send(c.key, c.again!, p.upload ?? chatUpload)} aria-label={`Try ${c.name} again`} data-chip-again>
                  Try again
                </button>
              )}
              <button
                type="button"
                className="chat-chip-x"
                onClick={() => {
                  c.stop?.abort();
                  if (c.thumb) URL.revokeObjectURL(c.thumb);
                  setChips((cs) => cs.filter((x) => x.key !== c.key));
                }}
                aria-label={`${c.stop ? "Stop sending" : "Remove"} ${c.name}`}
                data-tip={c.stop ? "Stop" : "Remove"}
              >
                ✕
              </button>
              {!c.id && !c.error && <span className="chat-chip-bar" style={{ transform: `scaleX(${Math.max(0.04, c.progress)})` }} />}
            </div>
          ))}
        </div>
      )}
      {listener && (
        <div className={`chat-listener-note${asking ? " is-asking" : ""}`} role="status">
          <PartyAvatar party={{ id: listener.name, name: listener.name, kind: "agent" }} size={20} />
          <span className="chat-listener-status">
            {asking ? <>Send will ask <strong>{listener.name}</strong> with recent messages. Charges may apply.</>
              : question ? <>This message will skip <strong>{listener.name}</strong>.</>
              : text.includes("@") && chatMentionHandles(text).length ? <>Your @mention takes priority over <strong>{listener.name}</strong>.</>
              : <>End with <strong>?</strong> to ask <strong>{listener.name}</strong> · Turn off in More</>}
          </span>
          {question && (
            <button type="button" className="chat-link-btn" onClick={() => { setSkipAgent(!skipAgent); field.current?.focus(); }}>
              {skipAgent ? "Ask instead" : "Skip once"}
            </button>
          )}
        </div>
      )}
      <textarea
        ref={field}
        className="chat-compose-field"
        rows={1}
        value={text}
        disabled={!!p.disabled}
        placeholder={p.disabled ?? p.placeholder}
        aria-label={p.placeholder}
        aria-autocomplete={trigger && options.length > 0 ? "list" : undefined}
        aria-controls={trigger && options.length > 0 ? `chat-ac-${p.root ? "thread" : "channel"}` : undefined}
        aria-activedescendant={trigger && options[pick] ? `chat-ac-${p.root ? "thread" : "channel"}-${pick}` : undefined}
        onChange={(e) => {
          if (ask) setAsk(null);
          if (!FLOWFORM && (e.nativeEvent as InputEvent).data === ":" && closeName(e.target)) return;
          setText(e.target.value);
          look(e.target);
          if (e.target.value) p.onTyping?.();
        }}
        onSelect={(e) => look(e.currentTarget)}
        onPaste={(e) => {
          const files = [...e.clipboardData.files];
          if (files.length) {
            e.preventDefault();
            addFiles(files);
          }
        }}
        onKeyDown={(e) => {
          // nothing typed here is the shell's (V, P, ⌘I…)
          e.stopPropagation();
          const mod = e.metaKey || e.ctrlKey;
          if (trigger && options.length) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              return setPick((i) => (i + 1) % options.length);
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              return setPick((i) => (i - 1 + options.length) % options.length);
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              return complete(pick);
            }
            if (e.key === "Escape") {
              e.preventDefault();
              return setTrigger(null);
            }
          }
          if (mod && e.key.toLowerCase() === "b") {
            e.preventDefault();
            return format("bold");
          }
          if (mod && e.key.toLowerCase() === "i") {
            e.preventDefault();
            return format("italic");
          }
          if (mod && e.shiftKey && e.key.toLowerCase() === "x") {
            e.preventDefault();
            return format("strike");
          }
          if (mod && e.key.toLowerCase() === "u") {
            e.preventDefault();
            return p.noFiles ? undefined : filePick.current?.click();
          }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            // Enter again on the question is the yes
            return sendNow(!!ask);
          }
          if (e.key === "ArrowUp" && !text && !chips.length && p.onEditLast) {
            if (p.onEditLast()) e.preventDefault();
          }
        }}
      />
      <div className="chat-compose-foot">
        <div className="chat-compose-tools" role="toolbar" aria-label="Formatting">
          <ToolBtn tip="Bold" kbd={keys("mod+B")} onClick={() => format("bold")}>
            <b>B</b>
          </ToolBtn>
          <ToolBtn tip="Italic" kbd={keys("mod+I")} onClick={() => format("italic")}>
            <i>I</i>
          </ToolBtn>
          <ToolBtn tip="Strikethrough" kbd={keys("shift+mod+X")} onClick={() => format("strike")}>
            <s>S</s>
          </ToolBtn>
          <ToolBtn tip="Code" onClick={() => format("code")}>
            <IconCode />
          </ToolBtn>
          <ToolBtn tip="Link" onClick={() => format("link")}>
            <IconLink />
          </ToolBtn>
          <ToolBtn tip="List" onClick={() => format("list")}>
            <IconList />
          </ToolBtn>
          <ToolBtn tip="Quote" onClick={() => format("quote")}>
            <IconQuote />
          </ToolBtn>
        </div>
        <span className="chat-compose-gap" />
        {!p.noFiles && (
          <>
            <ToolBtn tip="Attach files" kbd={keys("mod+U")} onClick={() => filePick.current?.click()} label="Attach files">
              <IconClip />
            </ToolBtn>
            {!p.noAttachFrom && (
              <ToolBtn tip="Attach from Vision or this computer's approved folders" onClick={() => setFrom((x) => !x)} on={from} label="Attach from…">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M2.5 9.5v3a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3M8 2.5v7M5 6.5l3 3 3-3" />
                </svg>
              </ToolBtn>
            )}
          </>
        )}
        {!p.noFiles && gifsHere() && (
          <ToolBtn tip="GIFs" onClick={(el) => setGifs((x) => (x ? null : el))} on={!!gifs} label="GIFs">
            <span className="chat-tool-gif" aria-hidden>GIF</span>
          </ToolBtn>
        )}
        {gifs && (
          <GifShelf
            anchor={gifs}
            onClose={(how) => {
              setGifs(null);
              if (how === "key") field.current?.focus();
            }}
            onPick={(f) => {
              setGifs(null);
              addUploaded({ ...f, url: `/files/${f.id}` });
            }}
          />
        )}
        <div className="chat-compose-emoji">
          <ToolBtn tip="Emoji" onClick={(el) => setEmoji((x) => (x ? null : el))} onNear={() => FLOWFORM || void loadEmojiSet().catch(() => {})} on={!!emoji} label="Emoji">
            <IconReact />
          </ToolBtn>
          {emoji && (
            <EmojiPicker
              className={FLOWFORM ? "is-over-composer" : ""}
              anchor={FLOWFORM ? undefined : emoji}
              company
              onClose={(how) => {
                setEmoji(null);
                if (how === "key") field.current?.focus();
              }}
              onPick={(c) => {
                setEmoji(null);
                // the company's own is a word: it stands by itself, or it would stay text
                const before = field.current?.value.slice(0, field.current.selectionStart) ?? "";
                insert(c.startsWith(":") ? `${/\S$/.test(before) ? " " : ""}${c} ` : c);
              }}
            />
          )}
        </div>
        <button type="button" className={`chat-send${can ? " is-ready" : ""}`} onClick={() => sendNow(!!ask)} disabled={!can} data-tip={busy ? "Waiting for the files to land" : asking ? `Send and ask ${asking.name}` : "Send"} data-kbd="Enter" aria-label={asking ? `Send and ask ${asking.name}` : "Send"}>
          <IconSend />
        </button>
      </div>
      <input
        ref={filePick}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          addFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {drag && <div className="chat-drop-hint">Drop to attach</div>}
      {from && !p.noAttachFrom && <AttachFrom onPicked={addUploaded} onClose={() => setFrom(false)} />}
    </div>
  );
}

function ToolBtn({ tip, kbd, onClick, onNear, children, on, label }: { tip: string; kbd?: string; onClick(el: HTMLElement): void; onNear?(): void; children: React.ReactNode; on?: boolean; label?: string }) {
  return (
    <button type="button" className={`chat-tool${on ? " is-on" : ""}`} onMouseDown={(e) => e.preventDefault()} onPointerEnter={onNear} onClick={(e) => onClick(e.currentTarget)} data-tip={tip} data-kbd={kbd} aria-label={label ?? tip}>
      {children}
    </button>
  );
}

/** a card on a grid: a square with a corner turned */
function PlaceGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="2" width="12" height="12" rx="2.5" />
      <path d="M5 6.5h6M5 9.5h4" strokeLinecap="round" />
    </svg>
  );
}
