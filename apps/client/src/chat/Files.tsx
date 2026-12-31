/**
 * Files in a message, drawn as what they are: pictures and GIFs as pictures (a press opens them large),
 * video and audio as players, a CAD part as the CAD card's still that turns (`CadPreview`), anything else
 * a row with its name, size and a download. Link previews as a quiet card under the words. Every
 * `/files/…` is read from whichever server ChatForm is on, with that server's own sign-in (chat/chatFiles.tsx):
 * Foundation's archive, or a chat server's files with its bearer.
 *
 * A picture holds its box from the width and height the server kept, so the timeline doesn't move when it lands,
 * and fades in. A GIF is asked for as the file it is, so it plays.
 *
 * A link preview is what the server read from the page (its site, title and description, shown at once). Its
 * picture is at the other site's address, so it follows the rule for every picture from elsewhere (DESIGN.md,
 * "Pictures and links from elsewhere"): a dashed pill naming the host and **Load image**, which loads that one
 * picture, this time, with no referrer. Only a picture the server itself holds (`/files/…`) shows on sight.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import type { ChatFile, ChatLinkPreview } from "@foundation/protocol";
import { CadAttachment } from "./CadAttachment";
import { ChatImage, chatFileLink, useChatFileSrc } from "./chatFiles";
import { CHAT_REMOTE } from "./server";
import { chatPictureTier, isGif, pictureBox } from "./serverLogic";
import { bytes, fileKind, previewShape } from "./logic";
import { FLOWFORM } from "../backend/line";
import { GifPicture } from "./Gif";
import { VideoClip, VoiceClip } from "./Player";
import { canPut, IconToGrid, PutOnGrid, WentTo } from "./PutOnGrid";
import { IconDownload, IconFile } from "./Icons";
import "./bell.css";

export const fileSrcOf = (f: Pick<ChatFile, "id">) => `/files/${encodeURIComponent(f.id)}`;

/** as many pictures as an album shows; the rest are behind the last one, and stepped to from any */
const ALBUM = 6;

/** `src` overrides where the file is read from (the design page draws fixtures with no server) */
export function ChatFiles({ files, srcOf = fileSrcOf, unsent }: { files: ChatFile[]; srcOf?: (f: ChatFile) => string; /** on a message still on its way: it goes on a grid once it is said */ unsent?: boolean }) {
  const [big, setBig] = useState<ChatFile | null>(null);
  const [putting, setPutting] = useState<ChatFile | null>(null);
  if (!files.length) return null;
  const puts = (f: ChatFile) => !unsent && canPut(srcOf(f));
  const pictures = files.filter((f) => fileKind(f) === "image");
  const rest = files.filter((f) => fileKind(f) !== "image");
  return (
    <div className="chat-files">
      {pictures.length > 0 && (
        <div className={`chat-pictures${FLOWFORM ? "" : " is-fit"}${pictures.length > 1 ? ` is-many${FLOWFORM ? "" : ` is-album is-${Math.min(pictures.length, ALBUM)}`}` : ""}`}>
          {(FLOWFORM ? pictures : pictures.slice(0, ALBUM)).map((f, i) => {
            // a GIF can be held still, and stops off screen (the Flowform line draws it as it did)
            const Draw = isGif(f) && !FLOWFORM ? GifPicture : Picture;
            const more = !FLOWFORM && i === ALBUM - 1 ? pictures.length - ALBUM : 0;
            return <Draw key={f.id} file={f} src={srcOf(f)} many={pictures.length > 1} more={more} onOpen={() => setBig(f)} />;
          })}
        </div>
      )}
      {rest.map((f) => (
        <FileBody key={f.id} file={f} src={srcOf(f)} onPut={puts(f) ? () => setPutting(f) : undefined} />
      ))}
      <Lightbox file={big} src={big ? srcOf(big) : ""} onClose={() => setBig(null)} among={pictures} onStep={setBig} onPut={big && puts(big) ? () => (setPutting(big), setBig(null)) : undefined} />
      {!FLOWFORM && !unsent && files.map((f) => <WentTo key={f.id} file={f} src={srcOf(f)} named={files.length > 1} />)}
      <PutOnGrid file={putting} onClose={() => setPutting(null)} />
    </div>
  );
}

function Picture({ file, src, many, more, onOpen }: { file: ChatFile; src: string; many: boolean; more?: number; onOpen(): void }) {
  // the box it will fill, kept before a byte of it is here (the server's width and height), so nothing below moves
  const box = many ? null : pictureBox(file);
  return (
    <button
      type="button"
      className={`chat-picture${box ? " has-box" : ""}`}
      onClick={onOpen}
      data-tip={`${file.name} · ${bytes(file.size)}`}
      aria-label={more ? `Open ${file.name}, and ${more} more` : `Open ${file.name}`}
      style={box ? { width: box.width, aspectRatio: `${box.width} / ${box.height}` } : undefined}
    >
      <ChatImage src={src} alt={file.name} tier={chatPictureTier(file, many ? 256 : 512)} fit={many || box ? "cover" : undefined} />
      {!!more && <span className="chat-picture-more" aria-hidden>+{more}</span>}
    </button>
  );
}

function FileBody({ file, src, onPut }: { file: ChatFile; src: string; onPut?(): void }) {
  const kind = fileKind(file);
  const shown = useChatFileSrc(src, kind === "video" || kind === "audio");
  if (kind === "video")
    return (
      <div className="chat-player is-video">
        {FLOWFORM ? <video src={shown} controls preload="metadata" playsInline /> : <VideoClip src={shown} name={file.name} />}
        <FileRow file={file} src={src} quiet onPut={onPut} />
      </div>
    );
  if (kind === "audio")
    return (
      <div className="chat-player is-audio">
        <FileRow file={file} src={src} quiet onPut={onPut} />
        {FLOWFORM ? <audio src={shown} controls preload="metadata" /> : <VoiceClip src={shown} name={file.name} />}
      </div>
    );
  // the CAD card converts and places through Foundation's own server: on a chat server a part is a file to download
  if (kind === "cad" && !CHAT_REMOTE) return <CadAttachment file={file} src={src} />;
  return <FileRow file={file} src={src} onPut={onPut} />;
}

/** a file as a row: its mark, name, size and kind, and a download */
export function FileRow({ file, src, quiet, onPut, link = chatFileLink }: { file: Pick<ChatFile, "name" | "size" | "mime">; src: string; quiet?: boolean; onPut?(): void; link?: typeof chatFileLink }) {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toUpperCase().slice(0, 4) : "";
  return (
    <div className={`chat-file-row${quiet ? " is-quiet" : ""}`}>
      {!quiet && (
        <span className="chat-file-mark" aria-hidden>
          {ext || <IconFile />}
        </span>
      )}
      <span className="chat-file-text">
        <span className="chat-file-name" title={file.name}>{file.name}</span>
        <span className="chat-file-meta">{[bytes(file.size), kindWord(file)].filter(Boolean).join(" · ")}</span>
      </span>
      {onPut && (
        <button type="button" className="chat-icon-btn chat-file-put" onClick={onPut} data-tip="Put on a grid…" aria-label={`Put ${file.name} on a grid`} data-put-on-grid>
          <IconToGrid />
        </button>
      )}
      <a className="chat-icon-btn" {...link(src, file.name)} download={file.name} data-tip="Download" aria-label={`Download ${file.name}`}>
        <IconDownload />
      </a>
    </div>
  );
}

function kindWord(f: Pick<ChatFile, "name" | "mime">): string {
  const k = fileKind(f);
  return k === "cad" ? "CAD" : k === "pdf" ? "PDF" : k === "video" ? "Video" : k === "audio" ? "Audio" : k === "image" ? "Picture" : f.mime && f.mime !== "application/octet-stream" ? f.mime.split("/")[1]?.toUpperCase().slice(0, 12) ?? "" : "File";
}

/** a picture large, over everything; Esc or a press outside puts it back; the arrows step through the ones it is among */
export function Lightbox({ file, src, onClose, among, onStep, onPut }: { file: ChatFile | null; src: string; onClose(): void; among?: ChatFile[]; onStep?(f: ChatFile): void; onPut?(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const list = !FLOWFORM && file && onStep && among && among.length > 1 ? among : null;
  const at = list ? list.findIndex((f) => f.id === file!.id) : -1;
  const step = (by: number) => {
    const to = list?.[at + by];
    if (to) onStep!(to);
  };
  const stepper = useRef(step);
  stepper.current = step;
  useEffect(() => {
    if (!file) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        stepper.current(e.key === "ArrowRight" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [file, onClose]);
  // the keys are its own while it is open, and go back to where they were
  const open = !!file;
  useEffect(() => {
    if (!open || FLOWFORM) return;
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => from?.focus({ preventScroll: true });
  }, [open]);
  return createPortal(
    <AnimatePresence>
      {file && (
        <motion.div
          ref={box}
          tabIndex={-1}
          className={`chat-lightbox${FLOWFORM ? "" : " is-fit"}`}
          onPointerDown={(e) => e.target === e.currentTarget && onClose()}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-label={file.name}
        >
          <motion.figure key={file.id} initial={{ scale: 0.96, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.98, y: 4 }} transition={{ type: "spring", stiffness: 420, damping: 36 }}>
            {isGif(file) && !FLOWFORM ? <GifPicture file={file} src={src} large /> : <ChatImage src={src} alt={file.name} tier="orig" fit="contain" />}
            <figcaption>
              <span title={file.name}>{file.name}</span>
              <span className="chat-file-meta" aria-live="polite" data-lightbox-at>{list ? `${at + 1} of ${list.length} · ` : ""}{bytes(file.size)}</span>
              {onPut && (
                <button type="button" className="f-pill" onClick={onPut} data-put-on-grid>
                  Put on a grid…
                </button>
              )}
              <a className="f-pill" {...chatFileLink(src, file.name)} download={file.name}>
                Download
              </a>
              <button type="button" className="f-pill" onClick={onClose}>
                Close
              </button>
            </figcaption>
          </motion.figure>
          {list && (
            <>
              <button type="button" className="chat-lightbox-step is-before" onClick={() => step(-1)} disabled={at <= 0} aria-label="The picture before" data-lightbox-before>
                <StepMark back />
              </button>
              <button type="button" className="chat-lightbox-step is-after" onClick={() => step(1)} disabled={at >= list.length - 1} aria-label="The next picture" data-lightbox-after>
                <StepMark />
              </button>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

const StepMark = ({ back }: { back?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={back ? "M10 3 5 8l5 5" : "M6 3l5 5-5 5"} />
  </svg>
);

export function LinkPreviews({ previews }: { previews?: ChatLinkPreview[] }) {
  if (!previews?.length) return null;
  return (
    <div className="chat-previews">
      {previews.slice(0, 3).map((p) => (
        <LinkPreview key={p.url} p={p} />
      ))}
    </div>
  );
}

function LinkPreview({ p }: { p: ChatLinkPreview }) {
  // a link straight to a picture or a GIF: the picture, under the words
  if (previewShape(p) === "picture") {
    return (
      <div className="chat-preview is-picture" data-preview="picture">
        <PreviewImage src={p.image!} large link={p.url} />
      </div>
    );
  }
  return (
    <div className="chat-preview" data-preview="card">
      <a className="chat-preview-text" href={p.url} target="_blank" rel="noopener noreferrer">
        <span className="chat-preview-site">{p.site ?? hostOf(p.url)}</span>
        {p.title && <span className="chat-preview-title">{p.title}</span>}
        {p.description && <span className="chat-preview-desc">{p.description}</span>}
      </a>
      {p.image && <PreviewImage src={p.image} />}
    </div>
  );
}

/**
 * A preview's picture. One the server holds (`/files/…`) is read like any chat file. One at another site's address
 * waits for a press: nothing is asked of that site until then, and then only that picture, with no referrer.
 */
function PreviewImage({ src, large, link }: { src: string; large?: boolean; link?: string }) {
  const [load, setLoad] = useState(false);
  const cls = `chat-preview-img${large ? " is-large" : ""}`;
  if (src.startsWith("/files/")) {
    return (
      <span className={cls}>
        <ChatImage src={src} alt="" tier={large ? 512 : 256} fit={large ? undefined : "cover"} />
      </span>
    );
  }
  if (!/^https?:\/\//i.test(src)) return null;
  if (!load) {
    return (
      <span className={`md-img-remote chat-preview-wait${large ? " is-large" : ""}`} data-preview-wait>
        <span className="md-img-remote-label">
          Image from <b>{hostOf(src)}</b>
        </span>
        <button type="button" className="md-img-load" onClick={() => setLoad(true)}>
          Load image
        </button>
      </span>
    );
  }
  const img = <img className={cls} src={src} alt="" decoding="async" referrerPolicy="no-referrer" />;
  return large && link ? (
    <a href={link} target="_blank" rel="noopener noreferrer" className="chat-preview-open">
      {img}
    </a>
  ) : (
    img
  );
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
