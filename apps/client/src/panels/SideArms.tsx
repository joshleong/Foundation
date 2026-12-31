import type { CSSProperties } from "react";
import { elbow, frames, sheet, styles } from "./figureRig";

// All layers use the same scale as the face's 100 × 150 view box.
function Clay({ part, x = 0, y = 0 }: { part: keyof typeof frames; x?: number; y?: number }) {
  const [u, v, w, h, px, py] = frames[part];
  const style = {
    "--clay-x": x - px, "--clay-y": y - py, "--clay-w": w, "--clay-h": h,
    "--clay-size": `${sheet[0] / w * 100}% ${sheet[1] / h * 100}%`,
    "--clay-pos": `${u / (sheet[0] - w) * 100}% ${v / (sheet[1] - h) * 100}%`,
  } as CSSProperties;
  return <span className="together-clay" style={style} data-part={part} />;
}

export function ClayHead({ hair }: { hair: number }) {
  return <span className="together-facial">
    <Clay part="face" x={50} />
    <span className="together-hair"><Clay part={styles[hair]} x={50} /></span>
  </span>;
}

// Each elbow is fixed in the upper arm. The tighter poses are foreshortened
// towards the viewer, keeping both neighbours' faces clear in a crowded row.
const poses = {
  hello: { joint: "open", bend: 18, length: 32, wrist: -7 },
  peace: { joint: "open", bend: 20, length: 32, wrist: -12 },
  curl: { joint: "close", bend: 8, length: 28, wrist: -5 },
  low: { joint: "close", bend: 18, length: 17, wrist: 4 },
  offer: { joint: "offer", bend: 66, length: 24, wrist: 12 },
} as const;
export type Gesture = Exclude<keyof typeof poses, "offer"> | "rest";

function Forearm({ pose }: { pose: keyof typeof poses }) {
  const { joint, bend, length, wrist } = poses[pose];
  const [x, y] = elbow[joint];
  const style = {
    "--joint-x": x, "--joint-y": y, "--bend": bend + "deg", "--reach": pose === "low" ? 1 : length / 29,
    "--wrist": wrist + "deg", "--length": length,
  } as CSSProperties;
  return <span className="together-joint" data-pose={pose} style={style}>
    <span className={pose === "offer" ? "together-offer" : "together-arm is-curved"}>
      <span className="together-sleeve"><Clay part={pose === "low" ? "tucked" : "sleeve"} /></span>
      <span className="together-palm"><Clay part={pose === "peace" ? "peace" : "palm"} x={11} y={20} /></span>
    </span>
  </span>;
}

export function SideArms({ pose, left, paired }: { pose: Gesture; left: boolean; paired: boolean }) {
  const shape = pose === "rest" ? "rest" : paired ? "pair" : poses[pose].joint;
  return <span className="together-body together-limbs" data-side={left ? "left" : "right"}>
    <Clay part={shape} x={50} y={48} />
    {paired && <Forearm pose="offer" />}
    {pose !== "rest" && <Forearm pose={pose} />}
  </span>;
}
