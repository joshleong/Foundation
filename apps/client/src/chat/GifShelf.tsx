/**
 * The GIF shelf: the GIFs in conversations this person can read and the ones they kept, found by name and by the words
 * around them (apps/server/src/chatgifs.ts). It asks no service: what is typed goes to this server and no further, and the
 * foot says so. A pick goes on the message being written, to be sent with it.
 *
 * The keys stay in the field: arrows mark, Enter takes the marked one, Esc puts it away. Only the marked one moves.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { ChatFile, ChatGif } from "@foundation/protocol";
import { chatUpload } from "./chatFiles";
import { fileSrcOf } from "./Files";
import { GifImage, IconKeep } from "./Gif";
import { findGifs, keepGif, useLessMotion, useOnScreen } from "./gifs";
import { useAway, usePlaced } from "./placed";
import "./gif.css";

const COLS = 3;

export function GifShelf({ anchor, onPick, onClose }: { anchor: HTMLElement; onPick(f: ChatFile): void; onClose(how: "key" | "away"): void }) {
  const box = useRef<HTMLDivElement>(null);
  const placed = usePlaced(box, anchor);
  useAway(box, onClose, anchor);
  useEffect(() => {
    if (placed) box.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [placed]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ gifs: ChatGif[]; for: string } | null>(null);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  const ask = useCallback((words: string) => {
    const n = ++asked.current;
    return findGifs(words).then(
      // a slow answer to what was typed before doesn't replace a newer one
      (r) => n === asked.current && (setFound({ gifs: r.gifs, for: words }), setWhy("")),
      (e: Error) => n === asked.current && setWhy(e.message),
    );
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void ask(q.trim()), found ? 160 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, ask]);
  const add = async (f: File) => {
    setBusy(true);
    setWhy("");
    try {
      const up = await chatUpload(f);
      await keepGif(up.id, true);
      setQ("");
      await ask("");
    } catch (e) {
      setWhy((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return createPortal(
    <motion.div ref={box} className="chat-gifs is-on-page" role="dialog" aria-label="Pick a GIF" initial={{ opacity: 0, y: 4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 38 }} onKeyDown={(e) => e.stopPropagation()}>
      <GifShelfView
        gifs={found?.gifs ?? null}
        q={q}
        onQ={setQ}
        onPick={(g) => onPick(g.file)}
        onKeep={(g) => {
          setFound((x) => x && { ...x, gifs: x.gifs.map((y) => (y.file.id === g.file.id ? { ...y, kept: !g.kept } : y)) });
          void keepGif(g.file.id, !g.kept).catch((e: Error) => (setWhy(e.message), void ask(q.trim())));
        }}
        onAdd={(f) => void add(f)}
        busy={busy}
        why={why}
      />
    </motion.div>,
    document.body,
  );
}

export interface GifShelfViewProps {
  /** null while the first answer is on its way */
  gifs: ChatGif[] | null;
  q: string;
  onQ(q: string): void;
  onPick(g: ChatGif): void;
  onKeep(g: ChatGif): void;
  onAdd(f: File): void;
  busy?: boolean;
  why?: string;
  srcOf?(f: ChatFile): string;
}

export function GifShelfView({ gifs, q, onQ, onPick, onKeep, onAdd, busy, why, srcOf = fileSrcOf }: GifShelfViewProps) {
  const [mark, setMark] = useState(-1);
  const scroll = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const list = gifs ?? [];
  const words = q.trim();
  const marked = list[mark];
  // searching marks the best one, so Enter takes it
  useEffect(() => {
    setMark(words && gifs?.length ? 0 : -1);
    scroll.current?.scrollTo({ top: 0 });
  }, [words, gifs?.length]);
  const move = (to: number) => {
    const n = Math.max(0, Math.min(list.length - 1, to));
    setMark(n);
    scroll.current?.querySelector(`[data-gif-at="${n}"]`)?.scrollIntoView({ block: "nearest" });
  };
  return (
    <>
      <input
        className="chat-gifs-search"
        value={q}
        placeholder="Find a GIF by name, or by what was said"
        onChange={(e) => onQ(e.target.value)}
        onKeyDown={(e) => {
          const step = e.key === "ArrowDown" ? COLS : e.key === "ArrowUp" ? -COLS : mark >= 0 && e.key === "ArrowRight" ? 1 : mark >= 0 && e.key === "ArrowLeft" ? -1 : 0;
          if (step && list.length) {
            e.preventDefault();
            move(mark < 0 ? 0 : mark + step);
          } else if (e.key === "Enter" && marked) {
            e.preventDefault();
            onPick(marked);
          }
        }}
        role="combobox"
        aria-label="Find a GIF"
        aria-expanded="true"
        aria-controls="chat-gifs-list"
        aria-activedescendant={marked ? `chat-gif-${mark}` : undefined}
      />
      <div ref={scroll} className="chat-gifs-scroll" tabIndex={-1}>
        <div id="chat-gifs-list" className="chat-gifs-grid" role="listbox" aria-label="GIFs">
          {list.map((g, i) => (
            <Cell key={g.file.id} g={g} i={i} marked={i === mark} src={srcOf(g.file)} onMark={() => mark !== i && setMark(i)} onPick={() => onPick(g)} />
          ))}
        </div>
        {gifs && !list.length && <p className="chat-gifs-none">{words ? `No GIF here goes by “${words}”.` : "No GIFs yet. Ones sent in your conversations are kept here, and you can add your own."}</p>}
      </div>
      <div className="chat-gifs-foot">
        {why ? (
          <span className="chat-gifs-said is-bad" role="alert">{why}</span>
        ) : marked ? (
          <span className="chat-gifs-said">
            <b>{marked.file.name}</b>
            <span>{marked.from ? `${marked.from.by} in ${marked.from.channel.name}${marked.words ? `: ${marked.words}` : ""}` : "Yours, not sent yet"}</span>
          </span>
        ) : (
          <span className="chat-gifs-said">
            <span>From conversations you can read. What you type is searched here and sent nowhere else.</span>
          </span>
        )}
        {marked && (
          <button type="button" className="chat-gifs-keep" onClick={() => onKeep(marked)} aria-pressed={marked.kept} aria-label={`Keep ${marked.file.name} on your shelf`} data-tip={marked.kept ? "Kept: press to let it go" : "Keep it first on your shelf"} data-gif-shelf-keep>
            <IconKeep on={marked.kept} />
          </button>
        )}
        <button type="button" className="f-pill" disabled={busy} onClick={() => file.current?.click()} data-gif-add>
          {busy ? "Adding…" : "Add a GIF"}
        </button>
        <input ref={file} type="file" accept="image/gif" hidden onChange={(e) => (e.target.files?.[0] && onAdd(e.target.files[0]), (e.target.value = ""))} data-gif-file />
      </div>
    </>
  );
}

/** one on the shelf: asked for when it first comes into view (a GIF has no small copy), and moving while marked */
function Cell({ g, i, marked, src, onMark, onPick }: { g: ChatGif; i: number; marked: boolean; src: string; onMark(): void; onPick(): void }) {
  const box = useRef<HTMLButtonElement>(null);
  const { here, was } = useOnScreen(box);
  const quiet = useLessMotion();
  return (
    <button ref={box} id={`chat-gif-${i}`} type="button" role="option" tabIndex={-1} aria-selected={marked} aria-label={g.file.name} className={`chat-gifs-cell${marked ? " is-marked" : ""}`} onPointerMove={onMark} onClick={onPick} data-gif-at={i} data-gif-name={g.file.name}>
      {was && <GifImage src={src} alt="" runs={marked && here && !quiet} fit="cover" />}
      {g.kept && (
        <span className="chat-gifs-kept">
          <IconKeep on />
        </span>
      )}
    </button>
  );
}
