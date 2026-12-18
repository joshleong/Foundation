/**
 * One clip, opened: mark it up, write a note on it, talk over it.
 *
 * Marks are drawn straight onto the capture (a pen, an arrow, a box, words), in inks that read on
 * any screenshot. They stay marks: Undo takes the last one back, and the picture that is saved
 * and dragged out is the capture with the marks drawn in by the same painter (marks.ts). The note
 * and the voice note travel with the clip when it leaves the clipboard.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MARK_INKS, MARK_TOOLS, clipLine, clock, type Clip, type Mark, type MarkInk, type MarkTool } from "./clip";
import { ArrowGlyph, BackGlyph, BoxGlyph, TextGlyph, UndoGlyph } from "./glyphs";
import { INK_TOKEN, drawMark, drawMarks, flatten, inkColours, markScale, thumbnail } from "./marks";
import { partOf, patchClip, removeClips, usePartUrl } from "./store";
import { copyPicture } from "./take";
import { NoteRecording, browserEnv, type RecSnapshot } from "../notes/recorder";
import { CopyGlyph, MicGlyph, PenGlyph, StopGlyph, TrashGlyph } from "../shell/glyphs";

const TOOL: Record<MarkTool, { name: string; glyph: React.ReactNode }> = {
  pen: { name: "Pen", glyph: <PenGlyph /> },
  arrow: { name: "Arrow", glyph: <ArrowGlyph /> },
  box: { name: "Box", glyph: <BoxGlyph /> },
  text: { name: "Words", glyph: <TextGlyph /> },
};

/** the capture with its marks: a canvas over the picture, drawn in the picture's own pixels */
function MarkSurface({ clip, src, tool, ink, onMarks }: { clip: Clip; src: string; tool: MarkTool; ink: MarkInk; onMarks: (marks: Mark[]) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState<Mark | null>(null);
  const [typing, setTyping] = useState<{ x: number; y: number; text: string } | null>(null);
  const { width, height } = clip;

  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const inks = inkColours();
    ctx.clearRect(0, 0, width, height);
    drawMarks(ctx, clip.marks, inks, width, height);
    if (live) drawMark(ctx, live, inks, width, height);
  }, [clip.marks, live, width, height]);

  const at = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    // a pull that leaves the picture stays on it
    const on = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
    return [on(((e.clientX - r.left) / r.width) * width, width), on(((e.clientY - r.top) / r.height) * height, height)];
  };
  const commitText = () => {
    if (typing?.text.trim()) onMarks([...clip.marks, { tool: "text", ink, points: [[typing.x, typing.y]], text: typing.text.trim() }]);
    setTyping(null);
  };
  const size = markScale(width, height).text;

  return (
    <div className={`ce-surface is-${tool}`} style={{ aspectRatio: `${width} / ${height}` }}>
      <img src={src} alt={clip.name} draggable={false} />
      <canvas
        ref={canvas}
        width={width}
        height={height}
        data-mark-surface
        // the press that places words must not take the focus back from the box it just opened
        onMouseDown={(e) => tool === "text" && e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const p = at(e);
          if (tool === "text") {
            // a press while words are being written keeps them, then starts the next
            commitText();
            return setTyping({ x: p[0], y: p[1], text: "" });
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          setLive({ tool, ink, points: [p] });
        }}
        onPointerMove={(e) => {
          if (!live) return;
          const p = at(e);
          setLive(live.tool === "pen" ? { ...live, points: [...live.points, p] } : { ...live, points: [live.points[0], p] });
        }}
        onPointerUp={() => {
          if (!live) return;
          const [a, b] = [live.points[0], live.points[live.points.length - 1]];
          // an arrow or a box needs somewhere to go; a pen's dot is a mark
          if (live.tool === "pen" || Math.hypot(b[0] - a[0], b[1] - a[1]) > 3) onMarks([...clip.marks, live]);
          setLive(null);
        }}
        onPointerCancel={() => setLive(null)}
      />
      {typing && (
        <textarea
          className="ce-typing"
          autoFocus
          rows={1}
          value={typing.text}
          placeholder="Words"
          style={{ left: `${(typing.x / width) * 100}%`, top: `${(typing.y / height) * 100}%`, fontSize: `calc(${size} * 100cqw / ${width})`, color: `var(${INK_TOKEN[ink]})` }}
          onChange={(e) => setTyping({ ...typing, text: e.target.value })}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), commitText());
            if (e.key === "Escape") setTyping(null);
            e.stopPropagation();
          }}
        />
      )}
    </div>
  );
}

/** talk over a clip: Record opens the microphone (only then), Stop keeps what was said */
function VoiceNote({ clip }: { clip: Clip }) {
  const url = usePartUrl(clip.voice ? clip.id : null, "voice");
  const rec = useRef<NoteRecording | null>(null);
  const [snap, setSnap] = useState<RecSnapshot | null>(null);
  useEffect(() => () => rec.current?.close(), []);

  const record = () => {
    rec.current?.close();
    const r = (rec.current = new NoteRecording(browserEnv(), "audio"));
    r.subscribe((s) => {
      setSnap(s);
      if (s.state === "review" && s.clip) {
        const { blob, ms, mime } = s.clip;
        void patchClip(clip.id, { voice: { ms, mime } }, { voice: blob }).then(() => (r.close(), setSnap(null)));
      }
    });
    void r.record();
  };

  if (snap?.state === "recording" || snap?.state === "asking")
    return (
      <div className="ce-voice is-live">
        <i className="ce-level" style={{ transform: `scaleX(${Math.max(0.04, snap.level)})` }} />
        <span>{snap.state === "asking" ? "Opening the microphone…" : `Recording · ${clock(snap.elapsed)}`}</span>
        <button type="button" className="cb-act is-live" onClick={() => rec.current?.stop()}>
          <StopGlyph />
          <span>Stop</span>
        </button>
      </div>
    );
  return (
    <div className="ce-voice">
      {clip.voice && url ? (
        <>
          <audio src={url} controls preload="metadata" />
          <button type="button" className="top-btn" aria-label="Remove the voice note" data-tip="Remove the voice note" onClick={() => void patchClip(clip.id, { voice: undefined })}>
            <TrashGlyph />
          </button>
        </>
      ) : (
        <button type="button" className="cb-act" onClick={record}>
          <MicGlyph />
          <span>Talk over it</span>
        </button>
      )}
      {snap?.failure && <p className="cb-said">{snap.failure.text}</p>}
    </div>
  );
}

export function ClipEditor({ clip, onBack }: { clip: Clip; onBack: () => void }) {
  const original = usePartUrl(clip.kind === "image" ? clip.id : null, "original");
  const video = usePartUrl(clip.kind === "video" ? clip.id : null, "video");
  const [tool, setTool] = useState<MarkTool>("pen");
  const [ink, setInk] = useState<MarkInk>("red");
  const [note, setNote] = useState(clip.note);
  const [copied, setCopied] = useState(false);
  const saving = useRef<number | undefined>(undefined);

  // the note is kept a moment after the last key, and at once on the way out
  const noteRef = useRef(note);
  noteRef.current = note;
  useEffect(() => {
    if (note === clip.note) return;
    window.clearTimeout(saving.current);
    saving.current = window.setTimeout(() => void patchClip(clip.id, { note }), 500);
  }, [note]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      window.clearTimeout(saving.current);
      if (noteRef.current !== clip.note) void patchClip(clip.id, { note: noteRef.current });
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  /** the marks changed: keep them, and redraw the picture that is saved and dragged out */
  const setMarks = async (marks: Mark[]) => {
    const base = await partOf(clip.id, "original");
    if (!base) return;
    const image = await flatten(base, marks, inkColours());
    await patchClip(clip.id, { marks }, { image, thumb: await thumbnail(image) });
  };

  const copy = async () => {
    const png = await partOf(clip.id, "image");
    if (!png) return;
    await copyPicture(png).then(() => (setCopied(true), window.setTimeout(() => setCopied(false), 1400))).catch(() => {});
  };

  return (
    <div className="clip-editor" data-clip-editor={clip.id}>
      <div className="ce-head">
        <button type="button" className="top-btn" onClick={onBack} aria-label="Back to the clipboard" data-tip="Back to the clipboard">
          <BackGlyph />
        </button>
        <span className="ce-name">
          <b>{clip.name}</b>
          <i>{clipLine(clip)}</i>
        </span>
        {clip.kind === "image" && (
          <button type="button" className={`top-btn${copied ? " is-on" : ""}`} onClick={() => void copy()} aria-label="Copy the picture" data-tip={copied ? "Copied" : "Copy the picture, marks and all"}>
            <CopyGlyph />
          </button>
        )}
        <button type="button" className="top-btn" aria-label="Take it off the clipboard" data-tip="Take it off the clipboard (its file stays in Screenshots)" onClick={() => (onBack(), void removeClips([clip.id]))}>
          <TrashGlyph />
        </button>
      </div>
      {clip.kind === "image" ? (
        <>
          <div className="ce-tools" role="toolbar" aria-label="Mark it up">
            <div className="cap-seg" role="radiogroup" aria-label="Tool">
              {MARK_TOOLS.map((t) => (
                <button key={t} type="button" role="radio" aria-checked={tool === t} className={tool === t ? "is-on" : ""} onClick={() => setTool(t)} aria-label={TOOL[t].name} data-tip={TOOL[t].name}>
                  {TOOL[t].glyph}
                </button>
              ))}
            </div>
            <div className="ce-inks" role="radiogroup" aria-label="Ink">
              {MARK_INKS.map((i) => (
                <button key={i} type="button" role="radio" aria-checked={ink === i} aria-label={i} className={ink === i ? "is-on" : ""} onClick={() => setInk(i)} style={{ color: `var(${INK_TOKEN[i]})` }} />
              ))}
            </div>
            <button type="button" className="top-btn" disabled={!clip.marks.length} onClick={() => void setMarks(clip.marks.slice(0, -1))} aria-label="Undo the last mark" data-tip="Undo the last mark">
              <UndoGlyph />
            </button>
          </div>
          {original && <MarkSurface clip={clip} src={original} tool={tool} ink={ink} onMarks={(m) => void setMarks(m)} />}
        </>
      ) : (
        video && (
          <>
            <video className="ce-video" src={video} controls playsInline />
            <div className="ce-export">
              <span>{clip.width} × {clip.height} · WebM</span>
              <a className="cb-act" href={video} download={clip.name}>Download video</a>
            </div>
          </>
        )
      )}
      <textarea className="ce-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="A note that travels with it" rows={3} aria-label="Note" onKeyDown={(e) => e.stopPropagation()} />
      {clip.kind === "image" && <VoiceNote clip={clip} />}
    </div>
  );
}
