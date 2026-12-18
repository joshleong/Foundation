/** Every section has its own temporary upload receipt. Paste intake lives once on the shell. */
import { useEffect, useLayoutEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { dismissUploads, foldUploads, retryUpload, uploadScope, uploadTotals, useUploads, type UploadItem } from "../lib/uploads";
import { CloseGlyph, TickGlyph, WarnGlyph } from "./glyphs";
import { pasteFiles } from "../lib/ingest";
import { camera, onCamera } from "../state/camera";
import { SECTION_HEADER } from "../state/store";
import { floorInsets, getUi, useUi } from "../state/ui";

type Rect = { x: number; y: number; w: number; h: number };

export function UploadTray({ board, sectionId, rect }: { board: string; sectionId: string; rect: Rect }) {
  const scope = uploadScope(board, sectionId);
  const tray = useUploads(scope);
  return tray ? <Receipt key={scope} rect={rect} scope={scope} {...tray} /> : null;
}

function Receipt({ rect, ...props }: { rect: Rect; scope: string; items: UploadItem[]; folded: boolean }) {
  const anchor = useRef<HTMLDivElement>(null);
  const ui = useUi();
  const reduce = useReducedMotion();
  const { x, y, w, h } = rect;
  // Follow the visible part of this section. Read the published camera, never force a
  // layout or re-render React on a camera frame. The buttons stay at screen scale.
  useLayoutEffect(() => {
    const el = anchor.current;
    if (!el) return;
    const place = () => {
      const { scale, width, height } = camera;
      const floor = floorInsets();
      const left = Math.max(0, floor.left - camera.x - x * scale);
      const top = Math.max(SECTION_HEADER * scale, floor.top - camera.y - y * scale);
      const right = Math.min((w - 2) * scale, width - floor.right - camera.x - x * scale);
      const bottom = Math.min((h - 2) * scale, height - floor.bottom - camera.y - y * scale);
      const inset = 12;
      const available = Math.min(340, right - left - inset * 2);
      const room = bottom - top - inset * 2;
      el.hidden = ui.presenting || available < 152 || room < 56;
      if (el.hidden) return;
      el.style.width = available + "px";
      el.style.maxHeight = room + "px";
      el.style.transform = `translate(${(right - available - inset) / scale}px, ${(top + inset) / scale}px) scale(${1 / scale})`;
    };
    place();
    return onCamera(place);
  }, [x, y, w, h, ui]);
  return (
    <div className="section-uploads" ref={anchor} onPointerDown={(e) => e.stopPropagation()}>
      <motion.div initial={reduce ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 320, damping: 28 }}>
        <TrayView {...props} />
      </motion.div>
    </div>
  );
}

const MB = 1024 * 1024;
function size(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${Math.round(n / 1024)} KB`;
  return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
}

/** the tray itself; the design page shows it in each state without uploading */
export function TrayView({ items, folded, scope }: { items: UploadItem[]; folded: boolean } & ({ scope: string; demo?: never } | { demo: true; scope?: never })) {
  const t = uploadTotals(items);
  const previews = folded ? items.filter((it) => it.preview) : [];
  const tone = t.failed ? "bad" : t.busy ? "busy" : "ok";
  const title = t.busy
    ? `Uploading ${Math.min(t.done + t.failed + 1, t.total)} of ${t.total}`
    : t.failed
      ? `${t.failed} didn't upload`
      : `${t.total} added`;
  const act = (fn: (key: string) => void) => scope ? () => fn(scope) : undefined;
  return (
    <section className={`upload-tray f-glass is-${tone}${folded ? " is-folded" : ""}`} aria-label="Uploads">
      <header className="upload-head">
        <span className="upload-state" aria-hidden>
          {tone === "ok" ? <TickGlyph /> : tone === "bad" ? <WarnGlyph /> : <i className="upload-spin" />}
        </span>
        {previews.length > 0 && (
          <span className="upload-previews">
            {previews.map((it) => <img key={it.id} src={it.preview} alt="" title={it.name} draggable={false} />)}
          </span>
        )}
        <span className="upload-title" role="status" aria-atomic="true">{title}</span>
        <span className="upload-size">
          {t.busy ? `${size(t.loaded)} of ${size(t.size)}` : size(t.size)}
        </span>
        <button
          type="button"
          className="upload-btn"
          data-tip={folded ? "Show the files" : "Fold"}
          aria-label={folded ? "Expand uploads" : "Collapse uploads"}
          aria-expanded={!folded}
          onClick={act((key) => foldUploads(key, !folded))}
        >
          <svg className={`upload-chev${folded ? "" : " is-up"}`} aria-hidden width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 5 L7 9 L11 5" />
          </svg>
        </button>
        {!t.busy && (
          <button type="button" className="upload-btn" data-tip="Close" aria-label="Dismiss uploads" onClick={act(dismissUploads)}>
            <CloseGlyph />
          </button>
        )}
      </header>
      <div className="upload-meter" role={t.busy ? "progressbar" : undefined} aria-label={t.busy ? "Uploaded bytes" : undefined} aria-valuenow={t.busy ? Math.round(100 * t.fraction) : undefined}>
        <i style={{ transform: `scaleX(${t.fraction})` }} />
      </div>
      {!folded && (
        <ol className="upload-list">
          {items.map((it) => (
            <Row key={it.id} it={it} onRetry={act(() => retryUpload(it.id))} />
          ))}
        </ol>
      )}
      {!folded && t.failed > 0 && !t.busy && (
        <footer className="upload-foot">
          <span>Retry failed files or close to skip them.</span>
          {t.failed > 1 && (
            <button className="f-pill is-accent upload-retry-all" onClick={act(() => items.forEach((it) => retryUpload(it.id)))}>
              Retry all
            </button>
          )}
        </footer>
      )}
    </section>
  );
}

function Row({ it, onRetry }: { it: UploadItem; onRetry?: () => void }) {
  const dir = it.path && it.path.includes("/") ? it.path.slice(0, it.path.lastIndexOf("/") + 1) : "";
  const pct = it.size ? Math.round((100 * it.loaded) / it.size) : 0;
  return (
    <li className={`upload-row is-${it.state}`}>
      {it.preview ? <img className="upload-thumb" src={it.preview} alt="" draggable={false} /> : (
        <span className="upload-row-glyph" aria-hidden>
          {it.state === "done" ? "✓" : it.state === "failed" ? "!" : it.state === "sending" ? "↑" : "·"}
        </span>
      )}
      <span className="upload-row-main">
        <span className="upload-row-name" title={`${dir}${it.name}`}>
          {dir && <span className="upload-row-dir">{dir}</span>}
          {it.name}
        </span>
        {it.state === "failed" && <span className="upload-row-err" title={it.error}>{it.error}</span>}
      </span>
      {it.state === "failed" ? (
        <button type="button" className="upload-row-retry" onClick={onRetry}>
          Retry
        </button>
      ) : (
        <span className="upload-row-pct">{it.state === "waiting" ? "waiting" : it.state === "done" ? size(it.size) : `${pct}%`}</span>
      )}
      {it.state === "sending" && (
        <span className="upload-row-bar" aria-hidden>
          <i style={{ transform: `scaleX(${pct / 100})` }} />
        </span>
      )}
    </li>
  );
}

/** paste files onto the board: where the pointer is, unless someone is typing */
export function usePasteIntake() {
  const pointer = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
    };
    const paste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || getUi().presenting || getUi().command) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false']), .cm-editor, .xterm")) return;
      const cd = e.clipboardData;
      if (!cd) return;
      let files = [...cd.files];
      if (!files.length) files = [...cd.items].filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter((f): f is File => !!f);
      if (pasteFiles(files, pointer.current)) e.preventDefault();
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("paste", paste);
    };
  }, []);
}
