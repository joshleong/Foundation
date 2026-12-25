/**
 * A conversation's files (2026-12-12): the channel head's *Files* opens a panel of everything shared in it, newest
 * first (`GET /api/chat/channels/:id/files`): the pictures as a grid of thumbnails (a press opens the lightbox the
 * timeline uses), every other file as a row with its size, who shared it and when, and a download. *Show older*
 * pages back while the server says there is more. Removed messages' files are not listed.
 */

import { useCallback, useEffect, useState } from "react";
import type { ChatFile, ChatFileEntry } from "@foundation/protocol";
import { ChatImage, chatFileLink } from "./chatFiles";
import { Lightbox, fileSrcOf } from "./Files";
import { FLOWFORM } from "../backend/line";
import { GifImage } from "./Gif";
import { isGif } from "./serverLogic";
import { findFiles } from "./mediaLogic";
import { bytes, fileKind } from "./logic";
import { channelFiles } from "./model";
import { IconDownload, IconFile } from "./Icons";
import { ago } from "./Message";
import "./share.css";
import "./player.css";

export interface FilesPanelProps {
  files: ChatFileEntry[] | null;
  more?: boolean;
  loading?: boolean;
  why?: string;
  onMore?(): void;
  srcOf?: (f: ChatFile) => string;
}

/** the panel's body (presentational; the design page draws it from fixtures) */
export function FilesPanelView({ files, more, loading, why, onMore, srcOf = fileSrcOf }: FilesPanelProps) {
  const [big, setBig] = useState<ChatFile | null>(null);
  const [q, setQ] = useState("");
  const words = q.trim();
  const found = findFiles(files ?? [], words);
  const pictures = found.filter((x) => fileKind(x.file) === "image");
  const rest = found.filter((x) => fileKind(x.file) !== "image");
  // looking for one that isn't here yet: older ones are brought until it is, or there are no more
  const looking = !!words && !found.length && !!more && !why;
  useEffect(() => {
    if (looking && !loading) onMore?.();
  }, [looking, loading, onMore]);
  return (
    <div className="chat-files-panel" data-files-panel>
      {!FLOWFORM && !!files?.length && <input className="chat-files-find" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find by name, who sent it, or a kind (pdf, video)" aria-label="Find a file" data-files-find />}
      {pictures.length > 0 && (
        <>
          <div className="chat-pop-head">Pictures · {pictures.length}</div>
          <div className="chat-files-grid">
            {pictures.map((x) => (
              <button key={`${x.message}:${x.file.id}`} type="button" className="chat-files-thumb" onClick={() => setBig(x.file)} aria-label={`Open ${x.file.name}`} data-tip={`${x.file.name} · ${x.author.name} · ${ago(x.createdAt)}`} data-files-thumb={x.file.name}>
                {isGif(x.file) && !FLOWFORM ? <GifImage src={srcOf(x.file)} alt={x.file.name} runs={false} fit="cover" /> : <ChatImage src={srcOf(x.file)} alt={x.file.name} tier={256} fit="cover" />}
              </button>
            ))}
          </div>
        </>
      )}
      {rest.length > 0 && (
        <>
          <div className="chat-pop-head">Files · {rest.length}</div>
          <div className="chat-pop-list">
            {rest.map((x) => {
              const ext = x.file.name.includes(".") ? x.file.name.split(".").pop()!.toUpperCase().slice(0, 4) : "";
              return (
                <div key={`${x.message}:${x.file.id}`} className="chat-files-row" data-files-row={x.file.name}>
                  <span className="chat-file-mark" aria-hidden>
                    {ext || <IconFile />}
                  </span>
                  <span className="chat-file-text">
                    <span className="chat-file-name" title={x.file.name}>{x.file.name}</span>
                    <span className="chat-file-meta">{[bytes(x.file.size), x.author.name, ago(x.createdAt)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <a className="chat-icon-btn" {...chatFileLink(srcOf(x.file), x.file.name)} download={x.file.name} data-tip="Download" aria-label={`Download ${x.file.name}`}>
                    <IconDownload />
                  </a>
                </div>
              );
            })}
          </div>
        </>
      )}
      {files && !files.length && !loading && !why && <p className="chat-pop-note">Nothing shared here yet. Files and pictures sent in this conversation are kept here.</p>}
      {words && files && !found.length && !looking && !loading && <p className="chat-pop-note">No file here goes by “{words}”.</p>}
      {loading && <p className="chat-pop-note" role="status">Looking…</p>}
      {why && (
        <p className="chat-pop-note is-bad" role="alert">
          {why}
        </p>
      )}
      {more && !loading && onMore && (
        <button type="button" className="chat-link-btn chat-files-more" onClick={onMore} data-files-more>
          Show older files
        </button>
      )}
      <Lightbox file={big} src={big ? srcOf(big) : ""} onClose={() => setBig(null)} among={pictures.map((x) => x.file)} onStep={setBig} />
    </div>
  );
}

/** the panel, wired: the first page when it opens, more on *Show older* */
export function ChannelFilesPanel({ channel }: { channel: string }) {
  const [files, setFiles] = useState<ChatFileEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [why, setWhy] = useState("");
  const page = useCallback(
    (before?: number) => {
      setLoading(true);
      setWhy("");
      channelFiles(channel, before)
        .then((r) => {
          setFiles((xs) => (before === undefined ? r.files : [...(xs ?? []), ...r.files]));
          setMore(r.more);
        })
        .catch((e: Error) => setWhy(e.message))
        .finally(() => setLoading(false));
    },
    [channel],
  );
  useEffect(() => page(), [page]);
  const older = useCallback(() => void (files?.length && page(Math.min(...files.map((x) => x.seq)))), [files, page]);
  return <FilesPanelView files={files} more={more} loading={loading} why={why} onMore={older} />;
}
