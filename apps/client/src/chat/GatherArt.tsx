import { BODY, EYES, HAIR, HEAD, SMILE } from "../characters/PlainFigure";
import { coat, expression } from "../panels/figureColours";
import { Together, TogetherFigure } from "../panels/Together";
import type { FigureLook } from "../panels/togetherLooks";
import type { Look } from "./gatherLook";
import "./gather.css";

const group: FigureLook[] = [
  { hue: 4, hair: 2, drop: 20, lean: 1 },
  { hue: 1, hair: 1, drop: 7, lean: 1 },
  { hue: 0, hair: 4, drop: 14, lean: 0 },
  { hue: 3, hair: 3, drop: 0, lean: -1 },
  { hue: 5, hair: 0, drop: 20, lean: -1 },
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

const hairInk = "var(--color-chat-hair)";
const shine = "var(--color-people-shine)";

export function GatherMark({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 -36 184 184" aria-hidden>
    {[5, 0, 3].map((hue, i) => <g key={i} fill={coat(hue)} transform={`translate(${[0, 84, 42][i]} ${i === 2 ? 6 : -8})`}>
      <path d="M4 104v-8C4 73 20 67 39 63.5 42 63 43 61 43 57H57C57 61 58 63 61 63.5 80 67 96 73 96 96v8Q96 114 86 114H14Q4 114 4 104Z" />
      <rect {...HEAD} />
      <path stroke={expression(hue)} strokeWidth="6" strokeLinecap="round" d={EYES} />
    </g>)}
  </svg>;
}

export function Portrait({ look, size }: { look: Look; size: number }) {
  const hue = coat(look.hue);
  const ink = expression(look.hue);
  const hair = HAIR[look.hair];
  return <svg width={size} height={size} viewBox="10 -5 80 80" aria-hidden>
    <rect x="10" y="-5" width="80" height="80" fill={shine} />
    <rect x="10" y="-5" width="80" height="80" fill={hue} opacity=".25" />
    <g fill={hue}>
      <path d={BODY} />
      <circle cx="68.5" cy="37" r="4.6" />
      <path fill={hairInk} opacity=".22" d="M43 55h14v6Q49 68 42 61Z" />
      <rect {...HEAD} />
    </g>
    <g fill={hairInk}>{hair.ink}</g>
    <g fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round">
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
        <rect x="23" y="31" width="9" height="17" rx="4" fill={ink} />
        <rect x="68" y="31" width="9" height="17" rx="4" fill={ink} />
        <path d="M26 36v6M74 36v6" stroke={shine} opacity=".5" />
      </>}
    </g>
  </svg>;
}
