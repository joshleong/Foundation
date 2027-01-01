import { BODY, EYES, HAIR, HEAD, SMILE } from "../characters/PlainFigure";
import { coat, INK } from "../panels/figureColours";
import { Together, TogetherFigure } from "../panels/Together";
import type { FigureLook } from "../panels/togetherLooks";
import type { Look } from "./gatherLook";
import { CLEAR, MARK_BOX, PERSON, TRIO } from "./gatherMark";
import { useId } from "react";
import "./gather.css";

const group: FigureLook[] = [
  { hue: 5, hair: 2, drop: 20, lean: 1 },
  { hue: 3, hair: 1, drop: 7, lean: 1 },
  { hue: 0, hair: 4, drop: 14, lean: 0 },
  { hue: 1, hair: 3, drop: 0, lean: -1 },
  { hue: 2, hair: 0, drop: 20, lean: -1 },
];

export function GatherPeople() {
  return <div className="gather-people" aria-hidden>
    <Together size="18.6cqi" label="ChatForm">
      {group.map((look, i) => (
        <span className="together-seat is-on" key={look.hue}>
          <span className="together-stand"><TogetherFigure look={look} gesture={i === 0 ? "peace" : i === group.length - 1 ? "hello" : "rest"} /></span>
        </span>
      ))}
    </Together>
  </div>;
}

const shine = "var(--color-people-shine)";

const Person = () => <><path d={PERSON.body} /><circle {...PERSON.head} /></>;

export function GatherMark({ size = 24 }: { size?: number }) {
  const id = "gm" + useId().replace(/[^\w-]/g, "");
  const [left, right, front] = TRIO;
  const at = (p: { x: number; y: number }) => `translate(${p.x} ${p.y})`;
  return <svg width={size} height={size} viewBox={MARK_BOX} aria-hidden>
    {/* the two behind stop short of the one in front, whatever the mark lies on */}
    <mask id={id} maskUnits="userSpaceOnUse" x="-20" y="-50" width="230" height="230">
      <rect x="-20" y="-50" width="230" height="230" fill="white" />
      <g transform={at(front)} fill="black" stroke="black" strokeWidth={CLEAR * 2} strokeLinejoin="round"><Person /></g>
    </mask>
    <g mask={`url(#${id})`}>
      {[left, right].map((p) => <g key={p.tone} fill={`var(${p.tone})`} transform={at(p)}><Person /></g>)}
    </g>
    <g fill={`var(${front.tone})`} transform={at(front)}><Person /></g>
  </svg>;
}

export function Portrait({ look, size }: { look: Look; size: number }) {
  const hue = coat(look.hue);
  const hair = HAIR[look.hair];
  return <svg width={size} height={size} viewBox="10 -5 80 80" aria-hidden>
    <rect x="10" y="-5" width="80" height="80" fill={shine} />
    <rect x="10" y="-5" width="80" height="80" fill={hue} opacity=".25" />
    <g fill={hue}>
      <path d={BODY} />
      <circle cx="68.5" cy="37" r="4.6" />
      <path fill={INK} opacity=".22" d="M43 55h14v6Q49 68 42 61Z" />
      <rect {...HEAD} />
    </g>
    <g fill={INK}>{hair.ink}</g>
    <g fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round">
      <path d={hair.gloss} stroke={shine} opacity=".5" />
      <path d={EYES} strokeWidth="2.6" />
      <path d={SMILE} />
      {look.detail === "glasses" && <>
        <circle cx="41" cy="38" r="7" />
        <circle cx="59" cy="38" r="7" />
        <path d="M48 37h4M31 36h3M66 36h4" />
      </>}
      {look.detail === "headphones" && <>
        <path d="M26 36V29a24 24 0 0 1 48 0v7" strokeWidth="4" />
        <rect x="23" y="31" width="9" height="17" rx="4" fill={INK} />
        <rect x="68" y="31" width="9" height="17" rx="4" fill={INK} />
        <path d="M26 36v6M74 36v6" stroke={shine} opacity=".5" />
      </>}
    </g>
  </svg>;
}
