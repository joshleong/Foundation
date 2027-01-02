/**
 * A drawing as a file for a laser cutter: every shape is cut, scored, engraved or left out, each job has a colour of its
 * own (the way cutters' programs tell one from another), and everything is outlines at its real size, in millimetres.
 * Foundation only makes the file. A laser is started at the machine, by someone who can see it.
 */
import { LASER_INKS, mapOutline, matrixOf, matrixTimes, outlineOf, readOutline, through, vectorTree, type VectorArt, type VectorBranch, type VectorJob, type VectorMatrix, type VectorNode } from "@foundation/protocol";
import type { Outlined, OutlineDo } from "./engine/engine";

export type LaserJob = Exclude<VectorJob, "skip">;
export const LASER_JOBS: ReadonlyArray<{ id: LaserJob; name: string; color: string; said: string }> = [
  // the order they are run in: a piece that is cut free has moved
  { id: "engrave", name: "Engrave", color: LASER_INKS.engrave, said: "black" },
  { id: "score", name: "Score", color: LASER_INKS.score, said: "blue" },
  { id: "cut", name: "Cut", color: LASER_INKS.cut, said: "red" },
];
/** the engine's outline work (engine/run.ts), handed in so this reads the same in a test */
export type Work = (ask: { do: OutlineDo; a: string; a_evenodd?: boolean; b?: string; b_evenodd?: boolean; by?: number; cap?: string; join?: string; dash?: number[] }) => Promise<Outlined>;

export interface LaserFile {
  /** millimetres */
  w: number;
  h: number;
  jobs: Array<{ id: LaserJob; name: string; color: string; said: string; d: string; evenodd: boolean; pieces: number }>;
  /** what isn't in the file, and why */
  notes: string[];
}

const light = (c: string) => {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  return 0.299 * v[0]! + 0.587 * v[1]! + 0.114 * v[2]! > 0.94;
};

/**
 * Which job a shape has with nothing said: a fill is engraved where it is dark, and takes away what is under it where it
 * is as light as the stock; a line with no fill is scored. Nothing is ever cut without someone having said so.
 */
export async function laserOf(nodes: readonly VectorNode[], art: VectorArt, work: Work, mmWide: number = art.w): Promise<LaserFile> {
  const k = mmWide / art.w;
  const notes: string[] = [];
  const lines: Record<"cut" | "score", string[]> = { cut: [], score: [] };
  let dark = "";
  let waiting: string[] = [];
  let pictures = 0;
  let clipped = 0;
  const gather = async () => {
    if (!waiting.length) return;
    // in twos, so a thousand letters are ten rounds of joining and not a thousand
    let list = waiting;
    while (list.length > 1) {
      const next: string[] = [];
      for (let i = 0; i < list.length; i += 2) next.push(list[i + 1] === undefined ? list[i]! : (await work({ do: "unite", a: list[i]!, a_evenodd: true, b: list[i + 1]!, b_evenodd: true })).d);
      list = next;
    }
    dark = dark ? (await work({ do: "unite", a: dark, a_evenodd: true, b: list[0]!, b_evenodd: true })).d : list[0]!;
    waiting = [];
  };
  const walk = async (list: readonly VectorBranch[], up: VectorMatrix, held: VectorJob | undefined, windows: string[]) => {
    let inside = windows;
    for (const { node: n, kids } of list) {
      if (n.hidden) continue;
      const m = matrixTimes(up, matrixOf(n));
      const here = (d: string) => mapOutline(d, (x, y) => through(m, x, y));
      if (n.mask) {
        inside = [...windows, (await work({ do: "plain", a: here(outlineOf(n)), a_evenodd: !!n.evenodd })).d];
        continue;
      }
      const job = n.job ?? held;
      if (job === "skip") continue;
      if (n.type !== "group" && n.type !== "paint") {
        const own = here(outlineOf(n));
        const cutTo = async (d: string) => {
          for (const w of inside) if (d) d = (await work({ do: "common", a: d, a_evenodd: true, b: w, b_evenodd: true })).d;
          return d;
        };
        const solid = n.fills?.filter((f) => f.kind !== "image" && (f.a ?? 1) > 0.02);
        if (n.fills?.some((f) => f.kind === "image")) pictures++;
        if (job === "cut" || job === "score") {
          if (inside.length) clipped++;
          lines[job].push(own);
        } else {
          const engraved = job === "engrave";
          if (solid?.length && own) {
            const top = solid[solid.length - 1]!;
            const pale = top.kind === "solid" && light(top.color) && (top.a ?? 1) > 0.9;
            const d = await cutTo((await work({ do: "plain", a: own, a_evenodd: !!n.evenodd })).d);
            if (d && !pale) waiting.push(d);
            else if (d && (dark || waiting.length)) {
              await gather();
              dark = (await work({ do: "cut", a: dark, a_evenodd: true, b: d, b_evenodd: true })).d;
            }
          }
          const s = n.stroke;
          const inked = s?.paints.find((p) => p.kind !== "image");
          if (s && inked && own && !(inked.kind === "solid" && light(inked.color))) {
            if (!engraved && !solid?.length) {
              if (inside.length) clipped++;
              lines.score.push(own);
            } else {
              const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
              waiting.push(await cutTo((await work({ do: "drawn", a: own, a_evenodd: !!n.evenodd, by: s.w * scale, cap: s.cap, join: s.join, dash: s.dash?.map((v) => v * scale) })).d));
            }
          }
        }
      }
      if (kids.length) await walk(kids, m, job, n.clip ? [...inside, (await work({ do: "plain", a: here(outlineOf(n)) })).d] : inside);
    }
  };
  await walk(vectorTree(nodes), [1, 0, 0, 1, 0, 0], undefined, []);
  await gather();
  if (pictures) notes.push(`${pictures} picture${pictures === 1 ? " is" : "s are"} left out: a laser file holds outlines`);
  if (clipped) notes.push(`${clipped} line${clipped === 1 ? "" : "s"} in a frame or under a mask ${clipped === 1 ? "goes" : "go"} past its edge here: check ${clipped === 1 ? "it" : "them"} before cutting`);
  const sized = (d: string) => (k === 1 ? d : mapOutline(d, (x, y) => [x * k, y * k]));
  const count = (d: string) => (d.match(/M/g) ?? []).length;
  const by: Record<LaserJob, string> = { engrave: sized(dark), score: sized(lines.score.join("")), cut: sized(lines.cut.join("")) };
  return { w: art.w * k, h: art.h * k, notes, jobs: LASER_JOBS.flatMap((j) => (by[j.id] ? [{ ...j, d: by[j.id], evenodd: j.id === "engrave", pieces: count(by[j.id]) }] : [])) };
}

const r2 = (v: number) => String(Math.round(v * 100) / 100);
/** the sheet that goes with the file: its size, and the jobs in the order to run them */
export function laserSheet(name: string, f: LaserFile): string {
  return [
    name,
    `Sheet: ${r2(f.w)} by ${r2(f.h)} mm`,
    ...f.jobs.map((j, i) => `${i + 1}. ${j.name}: ${j.said}, ${j.pieces} outline${j.pieces === 1 ? "" : "s"}${j.id === "engrave" ? ", filled" : `, ${Math.round(longOf(j.d))} mm of line`}`),
    ...f.notes.map((n) => `Note: ${n}`),
    "Power and speed are the machine's and the stock's to say: test on a scrap first.",
  ].join("\n");
}
const xml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export function laserSvg(name: string, f: LaserFile): string {
  const groups = f.jobs.map((j) => `<g id="${j.name}" ${j.id === "engrave" ? `fill="${j.color}" fill-rule="evenodd"` : `fill="none" stroke="${j.color}" stroke-width="0.1"`}><path d="${j.d}"/></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(f.w)}mm" height="${r2(f.h)}mm" viewBox="0 0 ${r2(f.w)} ${r2(f.h)}"><title>${xml(name)}</title><desc>${xml(laserSheet(name, f))}</desc>${groups.join("")}</svg>`;
}

/** an outline as straight steps, none further than `off` from the curve */
export function straightened(d: string, off = 0.03): Array<{ points: Array<[number, number]>; closed: boolean }> {
  return (readOutline(d) ?? []).map(({ points, closed }) => {
    const out: Array<[number, number]> = points.length ? [[points[0]!.x, points[0]!.y]] : [];
    const legs = closed ? points.length : points.length - 1;
    for (let i = 0; i < legs; i++) {
      const [a, b] = [points[i]!, points[(i + 1) % points.length]!];
      if (a.out || b.in) {
        const [p, q] = [a.out ?? [a.x, a.y], b.in ?? [b.x, b.y]];
        // how many steps a curve needs follows how far its handles bend it
        const bend = Math.max(Math.hypot(a.x - 2 * p[0] + q[0], a.y - 2 * p[1] + q[1]), Math.hypot(p[0] - 2 * q[0] + b.x, p[1] - 2 * q[1] + b.y));
        const n = Math.min(200, Math.max(1, Math.ceil(Math.sqrt((0.75 * bend) / off))));
        for (let s = 1; s < n; s++) {
          const t = s / n;
          const u = 1 - t;
          out.push([u * u * u * a.x + 3 * u * u * t * p[0] + 3 * u * t * t * q[0] + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * p[1] + 3 * u * t * t * q[1] + t * t * t * b.y]);
        }
      }
      if (!(closed && i === legs - 1)) out.push([b.x, b.y]);
    }
    return { points: out, closed };
  });
}
const longOf = (d: string) => straightened(d, 0.2).reduce((sum, { points, closed }) => sum + points.reduce((l, p, i) => l + (i ? Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) : closed ? Math.hypot(p[0] - points[points.length - 1]![0], p[1] - points[points.length - 1]![1]) : 0), 0), 0);

/** the same jobs as a DXF (R12, which every cutter's program reads): a layer each, straight steps, up is up */
export function laserDxf(f: LaserFile): string {
  const out: Array<[number, string | number]> = [[0, "SECTION"], [2, "HEADER"], [9, "$ACADVER"], [1, "AC1009"], [9, "$INSUNITS"], [70, 4], [0, "ENDSEC"], [0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "LAYER"], [70, f.jobs.length]];
  const ink: Record<LaserJob, number> = { engrave: 7, score: 5, cut: 1 };
  for (const j of f.jobs) out.push([0, "LAYER"], [2, j.name.toUpperCase()], [70, 0], [62, ink[j.id]], [6, "CONTINUOUS"]);
  out.push([0, "ENDTAB"], [0, "ENDSEC"], [0, "SECTION"], [2, "ENTITIES"]);
  const v = (n: number) => String(Math.round(n * 1e4) / 1e4);
  for (const j of f.jobs)
    for (const { points, closed } of straightened(j.d)) {
      if (points.length < 2) continue;
      out.push([0, "POLYLINE"], [8, j.name.toUpperCase()], [66, 1], [70, closed ? 1 : 0], [10, "0"], [20, "0"], [30, "0"]);
      for (const [x, y] of points) out.push([0, "VERTEX"], [8, j.name.toUpperCase()], [10, v(x)], [20, v(f.h - y)], [30, "0"]);
      out.push([0, "SEQEND"], [8, j.name.toUpperCase()]);
    }
  out.push([0, "ENDSEC"], [0, "EOF"]);
  return `${out.map(([c, x]) => `${c}\n${x}`).join("\n")}\n`;
}
