/**
 * What the built-in browser downloaded, waiting for a person (server browserdownloads.ts; Josh: "Yes, with a press").
 * A glass sheet in the page's top right, a row for each: **Keep** puts it in the grid's files, **Throw away** deletes
 * it from the server, and left alone it goes by itself at the time it says. Kept, it can be put on the grid as a card.
 * The Browser tool and a page card share it; a page card hears only of its own page's.
 */

import { useLayoutEffect, useRef, type RefObject } from "react";
import { sizeWords } from "../chat/serverLogic";
import { camera, onCamera } from "../state/camera";
import { activeBoard } from "../sync/board";
import { openHit } from "./CommandBar";
import type { DownloadInfo, HostBrowserHandle } from "./hostBrowser";

const clock = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** what a row says under the file's name */
export function downloadWords(d: DownloadInfo, here: boolean): string {
  if (d.state === "coming") return d.total ? `Downloading, ${Math.min(99, Math.floor((d.got / d.total) * 100))}% of ${sizeWords(d.total)}` : d.got ? `Downloading, ${sizeWords(d.got)} so far` : "Downloading";
  if (d.state === "held") return `${sizeWords(d.total)} from ${d.from}${d.agent ? `, for ${d.agent}` : ""}. ${d.until ? `Goes at ${clock(d.until)} unless kept.` : ""}`.trim();
  if (d.state === "kept") return `In ${here ? "this" : "another"} grid's files${d.by ? `, kept by ${d.by}` : ""}`;
  return d.note || "It didn't download.";
}

/**
 * A sheet on a card keeps its size on the screen as the grid is zoomed out, up to the whole width of its card: it asks
 * a question, so it has to read from where the person is. The page is measured once, not on every step of a zoom.
 */
function useScreenSize(ref: RefObject<HTMLDivElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    const page = el?.parentElement;
    if (!on || !el || !page || !page.offsetWidth) return;
    const unit = page.getBoundingClientRect().width / page.offsetWidth / camera.scale;
    const margin = page.offsetWidth - el.offsetLeft - el.offsetWidth;
    const room = (page.offsetWidth - 2 * margin) / el.offsetWidth;
    const size = () => el.style.setProperty("--sheet-k", String(Math.max(1, Math.min(1 / (unit * camera.scale), room))));
    size();
    return onCamera(size);
  }, [ref, on]);
}

export function DownloadsSheet({ list, board, onKeep, onDrop, onPlace, onHide, onCard = false }: { list: DownloadInfo[]; board: string | undefined; onKeep: (id: string) => void; onDrop: (id: string) => void; onPlace: (d: DownloadInfo) => void; onHide: (id: string) => void; onCard?: boolean }) {
  const sheet = useRef<HTMLDivElement>(null);
  useScreenSize(sheet, onCard && list.length > 0);
  if (!list.length) return null;
  return (
    <div
      ref={sheet}
      className="btool-downloads"
      data-ink-kept
      role="region"
      aria-label="Downloads"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
      data-browser-downloads
    >
      {list.map((d) => {
        const here = d.board === board;
        return (
          <div key={d.id} className="btool-dl" data-browser-download={d.state}>
            <span className="btool-dl-mark" aria-hidden>
              {d.state === "kept" ? "✓" : d.state === "failed" ? "!" : "↓"}
            </span>
            <span className="btool-dl-words" role="status">
              <b data-tip={d.name}>{d.name}</b>
              <span>{downloadWords(d, here)}</span>
            </span>
            <span className="btool-dl-presses">
              {d.state === "held" && (
                <>
                  <button type="button" className="f-pill" onClick={() => onDrop(d.id)} data-tip="Delete it from the server" data-browser-download-drop>
                    Throw away
                  </button>
                  <button type="button" className="f-pill is-accent" onClick={() => onKeep(d.id)} data-tip="Keep it in this grid's files, like an upload" data-browser-download-keep>
                    Keep
                  </button>
                </>
              )}
              {d.state === "coming" && (
                <button type="button" className="f-pill" onClick={() => onDrop(d.id)} data-browser-download-drop>
                  Stop
                </button>
              )}
              {(d.state === "kept" || d.state === "failed") && (
                <button type="button" className="f-pill" onClick={() => onHide(d.id)} data-browser-download-hide>
                  {d.state === "kept" && here ? "Done" : "Close"}
                </button>
              )}
              {d.state === "kept" && here && (
                <button type="button" className="f-pill is-accent" onClick={() => onPlace(d)} data-tip="A card for it on this grid" data-browser-download-place>
                  Put on the grid
                </button>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** the sheet on a page: `section` is where a kept one's card goes (the section in use, when not said) */
export function BrowserDownloads({ b, section }: { b: HostBrowserHandle; section?: string }) {
  const board = activeBoard()?.boardId;
  // a sign-in's question sits in the same corner and is gone in a minute: one thing at a time
  if (b.offer) return null;
  return (
    <DownloadsSheet
      list={b.downloads}
      onCard={Boolean(section)}
      board={board}
      onKeep={(id) => b.send({ t: "download.keep", id, board })}
      onDrop={(id) => b.send({ t: "download.drop", id })}
      onPlace={(d) => {
        openHit({ source: "file", id: `file:${d.fileId}`, url: `/files/${d.fileId}`, title: d.name, snippet: "", score: 1 }, section);
        b.hideDownload(d.id);
      }}
      onHide={b.hideDownload}
    />
  );
}
