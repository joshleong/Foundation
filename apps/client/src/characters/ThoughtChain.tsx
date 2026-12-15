/**
 * The thought chain over an agent's tag (2026-12-10, Josh): its last two or three thoughts as round bubbles stacked up
 * from the tag like a message thread, the newest nearest the tag, its tail on the tag; the older ones fold into a
 * history button at the top that opens the full trace. A bubble is a goal (a ring that fills as the steps are done), a
 * kind of work (an icon that moves the way the work does: an eye that looks about, a pen that writes, dots between
 * steps), a look at the card it is working on, or a line of its reasoning. Two agents working together share one chain
 * between them, one on each side, as two people talking (`side`).
 *
 * Every bubble springs in from its tail and the others move up on the same spring (measured, then played from where
 * they were); one pushed past the top shrinks into the history button. Reduced motion: they are simply there.
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { getObject, useObjectSetVersion } from "../state/store";
import { useFileSrc } from "../lib/fileSrc";
import { EyeGlyph, ImageGlyph, PenGlyph, SparkGlyph, TimeGlyph, TickGlyph, FilesGlyph } from "../shell/glyphs";
import type { Thought } from "./thoughts";

export type Side = "right" | "left";
type Shown = Thought & { side?: Side };

function Dots() {
  return (
    <span className="thought-dots" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

/** the goal's ring: the done part filled in the agent's colour, the step under way breathing at its end */
function GoalRing({ done, total }: { done: number; total: number }) {
  const r = 8;
  const c = 2 * Math.PI * r;
  const at = total ? done / total : 0;
  const next = total ? Math.min(1, (done + 1) / total) : 0;
  return (
    <svg className="thought-ring" width="22" height="22" viewBox="0 0 22 22" aria-hidden>
      <circle className="thought-ring-track" cx="11" cy="11" r={r} />
      <circle className="thought-ring-next" cx="11" cy="11" r={r} strokeDasharray={`${c * next} ${c}`} />
      <circle className="thought-ring-done" cx="11" cy="11" r={r} strokeDasharray={`${c * at} ${c}`} />
    </svg>
  );
}

/** a look at the card it's on: a picture as itself, anything else as its kind and its name */
function CardPeek({ id }: { id: string }) {
  useObjectSetVersion();
  const o = getObject(id);
  const pic = o && "media" in o && o.media === "image" ? o.src : null;
  const url = useFileSrc(pic, Boolean(pic), { width: 320 });
  if (!o) return null;
  const kind = "panel" in o ? "App" : "media" in o ? (o.media === "image" ? "Picture" : o.media === "video" ? "Video" : "Sound") : "text" in o ? "Note" : "cols" in o ? "Table" : "sourceTableId" in o ? "Map" : "Card";
  return (
    <>
      {url ? (
        <span className="thought-peek-pic">
          <img src={url} alt="" draggable={false} decoding="async" />
        </span>
      ) : (
        <span className="thought-peek-mark" aria-hidden>
          {pic ? <ImageGlyph size={16} /> : <FilesGlyph size={16} />}
        </span>
      )}
      <span className="thought-peek-text">
        <span className="thought-peek-kind">{kind}</span>
        <b className="thought-peek-name">{o.name || "Untitled"}</b>
      </span>
    </>
  );
}

function Body({ t }: { t: Shown }) {
  switch (t.kind) {
    case "goal":
      return (
        <>
          <GoalRing done={t.done} total={t.total} />
          <span className="thought-text">
            <b className="thought-goal">{t.goal}</b>
            <span className="thought-sub">
              <span className="thought-count">
                {t.done}/{t.total}
              </span>
              {t.step && <span className="thought-step"> · {t.step}</span>}
            </span>
          </span>
        </>
      );
    case "work":
      return (
        <>
          <span className={`thought-icon is-${t.act ?? "busy"}`} data-act-glyph={t.act ?? undefined} aria-hidden>
            {t.act === "read" ? <EyeGlyph size={15} /> : t.act === "write" ? <PenGlyph size={15} /> : <Dots />}
          </span>
          <span className="thought-text thought-doing">{t.text}</span>
        </>
      );
    case "media":
      return <CardPeek id={t.id} />;
    case "think":
      return (
        <>
          <span className="thought-icon is-think" aria-hidden>
            <SparkGlyph size={15} />
          </span>
          <span className="thought-text thought-think">{t.text}</span>
        </>
      );
    case "end":
      return t.status === "pending" ? (
        <>
          <Dots />
          <span className="thought-text">Starting</span>
        </>
      ) : (
        <>
          <span className={`thought-icon is-end is-${t.status}`} aria-hidden>
            {t.status === "done" ? <TickGlyph size={13} /> : t.status === "stopped" ? "■" : "!"}
          </span>
          <span className="thought-text">{t.status === "done" ? "Done" : t.status === "stopped" ? "Stopped" : "Hit a problem"}</span>
        </>
      );
    case "answer":
      return <span className="thought-text thought-answer">{t.text}</span>;
  }
}

/** where each bubble was on the last frame, by key: the next one plays from there */
type Was = Map<string, DOMRect>;

export function ThoughtChain({
  shown,
  folded,
  side = "right",
  onHistory,
  onAnswer,
  label,
  status,
  endsAfter,
}: {
  shown: Shown[];
  folded: number;
  /** which way it leans: from a tag at the head's top right (right) or top left (left); a talk has both */
  side?: Side | "talk";
  /** press the history button: the full thought process */
  onHistory?: () => void;
  /** press what it said back: the whole conversation */
  onAnswer?: () => void;
  label: string;
  /** what its run is doing (data-run-card, for the checks) */
  status: string;
  /** a run that ended well shows its ✓ this long, then the chain goes (the cursor's) */
  endsAfter?: number;
}) {
  const root = useRef<HTMLOListElement>(null);
  const was = useRef<Was>(new Map());
  const foldedWas = useRef(folded);
  const last = shown[shown.length - 1];
  const doneKey = last && last.kind === "end" && last.status === "done" ? last.key : null;
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => {
    if (!doneKey || !endsAfter) return;
    const t = window.setTimeout(() => setGone(doneKey), endsAfter);
    return () => window.clearTimeout(t);
  }, [doneKey, endsAfter]);

  // the others move up on the spring as one comes in: each plays from where it was
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next: Was = new Map();
    const spring = getComputedStyle(el).getPropertyValue("--ease-spring").trim() || "cubic-bezier(0.22, 1.4, 0.36, 1)";
    el.querySelectorAll<HTMLElement>("[data-thought]").forEach((b) => {
      const r = b.getBoundingClientRect();
      const key = b.dataset.thought!;
      next.set(key, r);
      const old = was.current.get(key);
      if (reduce || !old || typeof b.animate !== "function") return;
      const dy = old.top - r.top;
      const dx = old.left - r.left;
      if (Math.abs(dy) < 1 && Math.abs(dx) < 1) return;
      b.animate([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 520, easing: spring, composite: "add" });
    });
    // the history button swallows what went past the top: it gulps
    const h = el.querySelector<HTMLElement>("[data-thought-history]");
    if (h && !reduce && folded > foldedWas.current && typeof h.animate === "function") {
      h.animate([{ scale: "1" }, { scale: "1.22" }, { scale: "0.94" }, { scale: "1" }], { duration: 460, easing: "ease-out" });
    }
    foldedWas.current = folded;
    was.current = next;
  });

  if (!shown.length || (doneKey && gone === doneKey)) return null;
  const newest = shown[shown.length - 1].key;
  const goal = shown.some((t) => t.kind === "goal");
  return (
    <ol ref={root} className={`thought-chain is-${side}${goal ? " has-plan" : ""}`} aria-label={label} data-run-card={status} data-thought-chain={side} {...(goal ? { "data-has-plan": "" } : {})}>
      {folded > 0 && (
        <li className="thought-history-row">
          <button type="button" className="thought-history" data-thought-history={folded} onClick={onHistory} aria-label={`${folded} earlier ${folded === 1 ? "thought" : "thoughts"}: open the whole thought process`} data-tip="The whole thought process">
            <TimeGlyph size={13} />
            <span className="thought-history-n">{folded}</span>
          </button>
        </li>
      )}
      {shown.map((t, i) => {
        const press = t.kind === "answer" ? onAnswer : onHistory;
        const bSide = t.side ?? (side === "talk" ? "right" : side);
        return (
          <li
            key={`${t.side ?? ""}${t.key}`}
            data-thought={`${t.side ?? ""}${t.key}`}
            className={`thought is-${t.kind} is-from-${bSide}${t.key === newest ? " is-newest" : ""}${t.kind === "answer" && t.withheld ? " is-withheld" : ""}${t.kind === "end" ? ` is-end-${t.status}` : ""}`}
            style={{ ["--n" as string]: shown.length - 1 - i } as CSSProperties}
            {...(t.kind === "work" ? { "data-council-doing": "", "data-act": t.act ?? undefined } : {})}
            {...(t.kind === "answer" ? { "data-council-answer": "" } : {})}
          >
            {press ? (
              <button type="button" className="thought-face" onClick={press} data-tip={t.kind === "answer" ? "The whole conversation, in the agents panel" : "The whole thought process"}>
                <Body t={t} />
              </button>
            ) : (
              <span className="thought-face">
                <Body t={t} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
