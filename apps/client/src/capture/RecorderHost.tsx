/**
 * What a recording needs from a window whether or not the clipboard is showing there: the place to
 * pull the part of the screen to record, and a pill to end it by when the clipboard is closed.
 * Mounted once per window that can start one.
 */
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { FrameInfo } from "./clip";
import { ExpandGlyph } from "../shell/glyphs";
import { LiveStrip } from "./LiveTake";
import { useAreaAsk, useBoardShown, useLive } from "./session";
import { Stage } from "./Stage";
import type { Pick } from "./take";

/** the stage over a page, holding the picture's own shape so that a pull lands where it looks like it does */
export function PageStage({ frame, info, areaOnly = false, onPick, onCancel }: { frame: HTMLCanvasElement; info: FrameInfo; areaOnly?: boolean; onPick: (p: Pick) => void; onCancel: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    frame.toBlob((b) => {
      if (gone || !b) return;
      setUrl((made = URL.createObjectURL(b)));
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [frame]);
  return createPortal(
    <div className="cap-over" role="dialog" aria-modal="true" aria-label={areaOnly ? "Pull the area to record" : "Pick what to capture"}>
      {url && (
        <div className="cap-over-fit" style={{ aspectRatio: `${info.width} / ${info.height}`, width: `min(100%, 100vh * ${info.width / info.height})` }}>
          <Stage info={info} frame={url} areaOnly={areaOnly} onPick={onPick} onCancel={onCancel} />
        </div>
      )}
    </div>,
    document.body,
  );
}

export function RecorderHost({ onOpen }: { /** show the clipboard; without it there is no pill */ onOpen?: () => void }) {
  const live = useLive();
  const ask = useAreaAsk();
  const shown = useBoardShown();
  const info = useMemo<FrameInfo | null>(() => ask && { id: 1, kind: "video", width: ask.width, height: ask.height, x: 0, y: 0, scale: window.devicePixelRatio || 1, windows: [], front: null }, [ask]);
  return (
    <>
      {ask && info && <PageStage frame={ask.frame} info={info} areaOnly onPick={(p) => ask.answer(p.rect)} onCancel={() => ask.answer(null)} />}
      {live && onOpen && !shown && (
        <div className="cb-pill f-room" data-recorder-pill>
          <LiveStrip live={live}>
            <button type="button" className="cb-round" aria-label="Open the clipboard" data-tip="Notes and transcript" onClick={onOpen}>
              <ExpandGlyph />
            </button>
          </LiveStrip>
        </div>
      )}
    </>
  );
}
