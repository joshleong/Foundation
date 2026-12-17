import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { VoiceRegion } from "@foundation/protocol";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Frame = Size & { image: string; title: string };
const min = 8;
const limit = (n: number, max: number) => Math.max(0, Math.min(max, n));

/** Selection is always in the source image's pixels, even across dialog resizes and reversed drags. */
export function rectangle(a: Point, b: Point): VoiceRegion {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x-b.x), height: Math.abs(a.y-b.y) };
}

export function adjust(box: VoiceRegion, size: Size, dx: number, dy: number, resize: boolean): VoiceRegion {
  const { x, y, width, height } = box;
  return resize
    ? { x, y, width: Math.max(min, limit(width + dx, size.width - x)), height: Math.max(min, limit(height + dy, size.height - y)) }
    : { ...box, x: limit(x + dx, size.width - width), y: limit(y + dy, size.height - height) };
}

export function RegionPicker({ frame, onChange, disabled, initial }: {
  frame: Frame; onChange(region?: VoiceRegion): void; disabled: boolean; initial?: VoiceRegion;
}) {
  const [box, set] = useState(initial);
  const start = useRef<{ id: number; point: Point; move?: VoiceRegion } | null>(null);
  const { width, height } = frame;
  function point(e: PointerEvent) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: limit(Math.round((e.clientX-rect.left)*width/rect.width), width),
      y: limit(Math.round((e.clientY-rect.top)*height/rect.height), height) };
  }
  function drag(e: PointerEvent) {
    const held = start.current;
    if (held?.id !== e.pointerId) return;
    const p = point(e);
    set(held.move ? adjust(held.move, frame, p.x-held.point.x, p.y-held.point.y, false) : rectangle(held.point, p));
  }
  function keys(e: KeyboardEvent) {
    if (disabled || start.current) return;
    if (e.key === "Escape") { e.preventDefault(); onChange(); return; }
    const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
    const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
    if (!dx && !dy) return;
    e.preventDefault();
    const step = e.altKey ? 1 : 8;
    set(adjust(box ?? { x: 0, y: 0, width, height }, frame, dx*step, dy*step, e.shiftKey));
  }
  const valid = box && box.width >= min && box.height >= min;
  return <>
    <div className="voice-frame voice-crop" aria-label="Draw a box. Arrows move, Shift and arrows resize. Alt for one pixel."
      role="group" tabIndex={0} onKeyDown={keys} onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0 || disabled) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const corner = (e.target as HTMLElement).dataset.corner;
        const held = (e.target as HTMLElement).closest(".voice-box");
        if (corner && box) {
          start.current = { id: e.pointerId, point: {
            x: corner.includes("w") ? box.x + box.width : box.x,
            y: corner.includes("n") ? box.y + box.height : box.y,
          }};
        } else {
          start.current = { id: e.pointerId, point: point(e), move: held ? box : undefined };
          if (!held) set(undefined);
        }
      }} onPointerMove={drag} onPointerUp={e => {
        if (start.current?.id !== e.pointerId) return;
        drag(e); start.current = null;
      }} onLostPointerCapture={() => { start.current = null; }} onPointerCancel={() => { start.current = null; set(undefined); }}>
      <img src={frame.image} draggable={false} alt={frame.title} />
      {box && <span className="voice-box" style={{
        left: box.x/width*100+"%", top: box.y/height*100+"%", width: box.width/width*100+"%", height: box.height/height*100+"%",
      }}>{["nw","ne","se","sw"].map(corner => <b key={corner} aria-hidden data-corner={corner} />)}</span>}
    </div>
    <p>{box ? "Drag the box to move it. Pull a corner or use Shift + arrows to resize." : "Draw a box around the part you want to use."}</p>
    <div className="voice-actions">
      <span aria-live="polite">{box && (valid ? box.width+" × "+box.height+" px" : "Draw a larger box")}</span>
      <button className="f-pill" disabled={disabled} onClick={() => onChange()}>Cancel crop</button>
      <button className="f-pill is-accent" disabled={disabled || !valid} onClick={() => onChange(box)}>Use area</button>
    </div>
  </>;
}

export function BoxIcon() {
  return <svg className="voice-box-icon" viewBox="0 0 52 40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
    <rect x="2" y="4" width="43" height="30" rx="4" />
    <path d="M3 11h41M7 7.5h1m4 0h1M8 17h7m-7 5h4m-4 5h6" opacity=".55"/>
    <rect x="20" y="15" width="19" height="13" rx="1" strokeDasharray="3 3" />
    <path className="voice-pointer" d="M33 22l16 7-7 2-3 7z" fill="var(--color-raise)" />
  </svg>;
}

const example = { width: 440, height: 156, title: "Example stock list",
  image: "data:image/svg+xml,"+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="440" height="156" fill="currentColor" font-family="sans-serif"><rect width="440" height="156" fill="white"/><text x="24" y="36" font-weight="bold">Inventory</text><path d="M24 52h392M24 98h392" stroke="currentColor" opacity=".2"/><text x="24" y="81">Aluminium</text><text x="348" y="81">16 kg</text><text x="24" y="128">Steel</text><text x="348" y="128">21 kg</text></svg>`),
};
export function RegionDemo() {
  const [result, set] = useState<VoiceRegion>();
  return <div className="voice-desk" data-region-demo>
    <header><strong>Choose an area</strong><span>Offline example</span></header>
    <RegionPicker frame={example} initial={{ x: 14, y: 56, width: 409, height: 38 }} disabled={false} onChange={set} />
    {result && <p role="status">Selected {result.width} × {result.height} px. Nothing was sent.</p>}
  </div>;
}
