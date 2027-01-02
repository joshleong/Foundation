/**
 * A drawing, drawn (protocol vectors.ts): its shapes as one SVG, from the shapes alone. The card, the editor, a replay
 * and the exported file all draw through this, so what is edited is what stands on the grid.
 */
import { createContext, memo, useContext, useId, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { matrixOf, outlineOf, strokesOf, vectorTree, type VectorArt, type VectorBranch, type VectorEffect, type VectorMatrix, type VectorNode, type VectorPaint } from "@foundation/protocol";
import { useFileSrc } from "../lib/fileSrc";
import { paintReady, usePaintPicture } from "./paint/layer";
import { faceOf, layText, type Look } from "./text";

/** pictures already at hand by their file's address (an exported file carries its own) */
export const PictureSource = createContext<ReadonlyMap<string, string> | null>(null);
/** what a paint layer goes by there: it is no file */
export const paintName = (layer: string) => `paint:${layer}`;
/** the paint layer a hand is on in the editor, painted straight onto its canvas; `apart`, the editor shows that canvas itself */
export const LivePaint = createContext<{ id: string; canvas: HTMLCanvasElement; apart: boolean } | null>(null);

const NO_STROKES: VectorNode[] = [];
/** each paint layer's strokes. They are beside the tree, so a stroke draws its layer again and nothing else */
const Strokes = createContext<ReadonlyMap<string, VectorNode[]>>(new Map());
function useStrokes(nodes: readonly VectorNode[]) {
  const was = useRef<ReadonlyMap<string, VectorNode[]>>(new Map());
  return useMemo(() => {
    const next = new Map<string, VectorNode[]>();
    for (const n of nodes) {
      if (n.type !== "paint") continue;
      const [now, old] = [strokesOf(nodes, n.id), was.current.get(n.id)];
      next.set(n.id, old && old.length === now.length && old.every((s, i) => s === now[i]) ? old : now);
    }
    const same = next.size === was.current.size && [...next].every(([id, l]) => was.current.get(id) === l);
    return same ? was.current : (was.current = next);
  }, [nodes]);
}

const mat = (m: VectorMatrix) => `matrix(${m.map((v) => Math.round(v * 1e6) / 1e6).join(" ")})`;
const placed = (n: VectorNode) => (n.m || n.x || n.y ? mat(matrixOf(n)) : undefined);

export const VectorFace = memo(function VectorFace({ nodes, art, name, width, height, style, children }: { nodes: readonly VectorNode[]; art: VectorArt; name?: string; width?: number | string; height?: number | string; style?: CSSProperties; children?: ReactNode }) {
  const uid = useId().replace(/[^\w-]/g, "");
  const tree = useMemo(() => vectorTree(nodes), [nodes]);
  const strokes = useStrokes(nodes);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${art.w} ${art.h}`} width={width ?? "100%"} height={height ?? "100%"} preserveAspectRatio="xMidYMid meet" style={style} role={name ? "img" : undefined} aria-label={name}>
      <Strokes.Provider value={strokes}>
        <Shapes list={tree} uid={uid} />
      </Strokes.Provider>
      {children}
    </svg>
  );
});

/** siblings back to front; a mask cuts the ones after it */
function Shapes({ list, uid }: { list: VectorBranch[]; uid: string }) {
  const at = list.findIndex((b) => b.node.mask && !b.node.hidden);
  if (at < 0) return list.map((b) => <Shape key={b.node.id} branch={b} uid={uid} />);
  const mask = list[at]!.node;
  const id = `${uid}m${mask.id}`;
  return (
    <>
      {list.slice(0, at).map((b) => <Shape key={b.node.id} branch={b} uid={uid} />)}
      <clipPath id={id}>
        <path d={outlineOf(mask)} transform={placed(mask)} clipRule={mask.evenodd ? "evenodd" : undefined} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <Shapes list={list.slice(at + 1)} uid={uid} />
      </g>
    </>
  );
}

const Shape = memo(function Shape({ branch, uid }: { branch: VectorBranch; uid: string }) {
  const n = branch.node;
  if (n.hidden) return null;
  const id = `${uid}${n.id}`;
  return (
    <g data-shape={n.id} transform={placed(n)} opacity={n.opacity} style={n.blend ? { mixBlendMode: n.blend } : undefined} filter={n.effects ? `url(#${id}e)` : undefined}>
      {n.effects && <Effects id={`${id}e`} n={n} effects={n.effects} />}
      {n.type === "text" ? <Words n={n} id={id} /> : n.type === "paint" ? <Painted n={n} id={id} /> : n.type !== "group" && <Outline n={n} id={id} />}
      {branch.kids.length > 0 &&
        (n.clip ? (
          <>
            <clipPath id={`${id}c`}>
              <path d={outlineOf(n)} />
            </clipPath>
            <g clipPath={`url(#${id}c)`}>
              <Shapes list={branch.kids} uid={uid} />
            </g>
          </>
        ) : (
          <Shapes list={branch.kids} uid={uid} />
        ))}
    </g>
  );
}, (a, b) => a.uid === b.uid && sameBranch(a.branch, b.branch));

const sameBranch = (a: VectorBranch, b: VectorBranch): boolean => a.node === b.node && a.kids.length === b.kids.length && a.kids.every((k, i) => sameBranch(k, b.kids[i]!));

function Effects({ id, n, effects }: { id: string; n: VectorNode; effects: VectorEffect[] }) {
  const out = Math.max(...effects.map((e) => (e.kind === "blur" ? e.r * 2 : e.r * 2 + Math.max(Math.abs(e.x), Math.abs(e.y))))) + (n.stroke?.w ?? 0);
  const shadows = effects.filter((e) => e.kind === "shadow");
  const blur = effects.find((e) => e.kind === "blur");
  return (
    <filter id={id} filterUnits="userSpaceOnUse" x={-out} y={-out} width={n.w + out * 2} height={n.h + out * 2} colorInterpolationFilters="sRGB">
      {blur && <feGaussianBlur stdDeviation={blur.r / 2} />}
      {shadows.map((e, i) => <feDropShadow key={i} dx={e.x} dy={e.y} stdDeviation={e.r / 2} floodColor={e.color} floodOpacity={e.a} />)}
    </filter>
  );
}

function Outline({ n, id }: { n: VectorNode; id: string }) {
  const d = useMemo(() => outlineOf(n), [n]);
  if (!n.fills && !n.stroke) return n.type === "frame" ? <path d={d} fill="none" /> : <path d={d} fill="none" pointerEvents="all" />;
  const rule = n.evenodd ? "evenodd" : undefined;
  const s = n.stroke;
  const inside = s?.align === "inside";
  // outside is drawn twice as wide with the fill over its inner half; with no fill there is nothing to hide it, so it is centred
  const outside = s?.align === "outside" && !!n.fills;
  const line = s?.paints.map((p, i) => {
    const key = `${id}s${i}`;
    return (
      <Ink key={key} id={key} paint={p} n={n}>
        {(ink, a) => <path d={d} fill="none" stroke={ink} strokeOpacity={a} strokeWidth={inside || outside ? s.w * 2 : s.w} strokeLinecap={s.cap} strokeLinejoin={s.join} strokeDasharray={s.dash?.join(" ")} clipPath={inside ? `url(#${id}i)` : undefined} />}
      </Ink>
    );
  });
  return (
    <>
      {inside && (
        <clipPath id={`${id}i`}>
          <path d={d} clipRule={rule} />
        </clipPath>
      )}
      {outside && line}
      {n.fills?.map((p, i) =>
        p.kind === "image" ? (
          <Picture key={i} id={`${id}p${i}`} n={n} d={d} paint={p} />
        ) : (
          <Ink key={i} id={`${id}f${i}`} paint={p} n={n}>
            {(ink, a) => <path d={d} fill={ink} fillOpacity={a} fillRule={rule} />}
          </Ink>
        ),
      )}
      {!outside && line}
    </>
  );
}

/** a paint as SVG says it: its colour, or a gradient declared beside the shape */
function Ink({ id, paint, n, children }: { id: string; paint: VectorPaint; n: VectorNode; children: (ink: string, a: number | undefined) => ReactNode }) {
  if (paint.kind === "solid") return children(paint.color, paint.a);
  if (paint.kind === "image") return null;
  const m = paint.m ?? [1, 0, 0, 1, 0, 0];
  const [w, h] = [n.w || 1, n.h || 1];
  const across = mat([m[0] * w, m[1] * h, m[2] * w, m[3] * h, m[4] * w, m[5] * h]);
  const stops = paint.stops.map((s, i) => <stop key={i} offset={s.at} stopColor={s.color} stopOpacity={s.a} />);
  return (
    <>
      {paint.kind === "linear" ? (
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0.5" x2="1" y2="0.5" gradientTransform={across}>{stops}</linearGradient>
      ) : (
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0.5" cy="0.5" r="0.5" gradientTransform={across}>{stops}</radialGradient>
      )}
      {children(`url(#${id})`, paint.a)}
    </>
  );
}

function Picture({ id, n, d, paint }: { id: string; n: VectorNode; d: string; paint: Extract<VectorPaint, { kind: "image" }> }) {
  const held = useContext(PictureSource);
  const live = useFileSrc(paint.src, !held, { width: Math.min(2048, Math.max(256, Math.ceil(n.w))) });
  const src = held ? held.get(paint.src) : live;
  const m = paint.m;
  return (
    <>
      <clipPath id={id}>
        <path d={d} clipRule={n.evenodd ? "evenodd" : undefined} />
      </clipPath>
      <g clipPath={`url(#${id})`} opacity={paint.a}>
        {src ? (
          m ? (
            <image href={src} width={1} height={1} preserveAspectRatio="none" transform={`scale(${n.w} ${n.h}) ${mat(m)}`} />
          ) : (
            <image href={src} width={n.w} height={n.h} preserveAspectRatio={paint.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice"} />
          )
        ) : (
          <path d={d} className="vector-waiting" />
        )}
      </g>
    </>
  );
}

/** a layer of paint. A press goes through it: where it has paint is for the editor to say (paint/layer.ts paintAt) */
function Painted({ n, id }: { n: VectorNode; id: string }) {
  const strokes = useContext(Strokes).get(n.id) ?? NO_STROKES;
  const held = useContext(PictureSource);
  const live = useContext(LivePaint);
  const mine = live?.id === n.id ? live : null;
  const made = usePaintPicture(n, strokes, !held, mine ? 500 : 0);
  // the canvas stays until the picture that takes its place is made, so putting the brush down shows nothing
  const last = useRef<HTMLCanvasElement | null>(null);
  if (mine) last.current = mine.apart ? null : mine.canvas;
  else if (last.current && paintReady(n, strokes)) last.current = null;
  const src = held ? held.get(paintName(n.id)) : made;
  const box = { width: n.w, height: n.h };
  const face = last.current ? (
    <foreignObject {...box}>
      <Canvas of={last.current} w={n.w} h={n.h} />
    </foreignObject>
  ) : mine ? null : src && <image href={src} {...box} preserveAspectRatio="none" />;
  return (
    <g pointerEvents="none">
      {n.radius ? (
        <>
          <clipPath id={`${id}r`}><path d={outlineOf(n)} /></clipPath>
          <g clipPath={`url(#${id}r)`}>{face}</g>
        </>
      ) : face}
    </g>
  );
}
function Canvas({ of, w, h }: { of: HTMLCanvasElement; w: number; h: number }) {
  return <div className="vector-canvas" style={{ width: w, height: h }} ref={(el) => void (el && of.parentElement !== el && el.replaceChildren(of))} />;
}

function Words({ n, id }: { n: VectorNode; id: string }) {
  const t = n.text!;
  const lines = useMemo(() => layText(t, n.w, n.h), [t, n.w, n.h]);
  const anchor = t.align === "center" ? "middle" : t.align === "right" ? "end" : undefined;
  // a browser counts the space after the last letter too: set to the right or the middle, that space isn't the words'
  const after = t.letter ?? 0;
  const x = t.align === "center" ? (n.w + after) / 2 : t.align === "right" ? n.w + after : 0;
  // a line under all the words can't be taken off some of them: with stretches, each says its own
  const under = (s: Look = {}) => [(s.underline ?? t.underline) && "underline", (s.strike ?? t.strike) && "line-through"].filter(Boolean).join(" ") || undefined;
  const words = (ink: string, a: number | undefined) => (
    <text fontFamily={faceOf(t.font)} fontSize={t.size} fontWeight={t.weight} fontStyle={t.italic ? "italic" : undefined} textDecoration={t.runs ? undefined : under()} letterSpacing={t.letter} textAnchor={anchor} fill={ink} fillOpacity={a} xmlSpace="preserve">
      {lines.map((l, i) => (
        <tspan key={i} x={x} y={l.y}>
          {l.runs.map((r, k) => (r.style || (t.runs && under()) ? <tspan key={k} fontFamily={r.style?.font && faceOf(r.style.font)} fontWeight={r.style?.weight} fontStyle={r.style?.italic === undefined ? undefined : r.style.italic ? "italic" : "normal"} fontSize={r.style?.size} textDecoration={under(r.style)} fill={r.style?.color}>{r.chars}</tspan> : r.chars))}
        </tspan>
      ))}
    </text>
  );
  return (
    <>
      {/* the whole box takes the pointer, not the letters alone */}
      <rect width={n.w} height={n.h} fill="none" pointerEvents="all" />
      {(n.fills ?? []).map((p, i) => <Ink key={i} id={`${id}t${i}`} paint={p} n={n}>{words}</Ink>)}
    </>
  );
}
