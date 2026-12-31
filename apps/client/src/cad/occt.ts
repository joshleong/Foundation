/**
 * STEP and IGES through OpenCascade (occt-import-js, WebAssembly): what it reads, as plain arrays a worker can hand over
 * whole. Runs in occtWorker.ts, or here where there are no workers.
 */
import init from "occt-import-js";
import wasmUrl from "occt-import-js/dist/occt-import-js.wasm?url";

type Color = [number, number, number];
interface OcctMesh {
  name?: string;
  color?: Color;
  attributes: { position: { array: ArrayLike<number> }; normal?: { array: ArrayLike<number> } };
  index: { array: ArrayLike<number> };
  /** each face of the solid: its first and last triangle, and its colour when it has one of its own */
  brep_faces?: Array<{ first: number; last: number; color: Color | null }>;
}
interface OcctNode {
  name: string;
  meshes: number[];
  children: OcctNode[];
}
interface OcctResult {
  success: boolean;
  root?: OcctNode;
  meshes: OcctMesh[];
}
type Read = (b: Uint8Array, p: object | null) => OcctResult;

export interface SolidMesh {
  name: string;
  color?: Color;
  position: Float32Array;
  normal?: Float32Array;
  index: Uint32Array;
  /** runs of triangles in a colour of their own */
  faces: Array<{ first: number; last: number; color: Color }>;
}
export interface Solids {
  meshes: SolidMesh[];
  /** the assembly as the file has it: what each group is called and which meshes are in it */
  root: OcctNode;
}

/**
 * How closely a curve is followed: chords within 0.06 % of the part's size, and never more than 10° of a bend apart
 * (2026-12-31; it was 0.4 % and 34°, which drew a round cabinet as a prism). It costs triangles, not time: a 49-part
 * assembly went from 2,800 to about 8,000 and reads as fast.
 */
const TESSELLATION = { linearUnit: "millimeter", linearDeflectionType: "bounding_box_ratio", linearDeflection: 0.0006, angularDeflection: 0.18 } as const;

let occt: Promise<{ ReadStepFile: Read; ReadIgesFile: Read }> | null = null;

export async function readSolids(kind: "step" | "iges", bytes: Uint8Array): Promise<Solids> {
  const o = await (occt ??= init({ locateFile: () => wasmUrl }) as Promise<{ ReadStepFile: Read; ReadIgesFile: Read }>);
  const r = kind === "iges" ? o.ReadIgesFile(bytes, TESSELLATION) : o.ReadStepFile(bytes, TESSELLATION);
  if (!r.success) throw new Error("OpenCascade couldn't read this file (damaged, or a STEP schema it doesn't know).");
  if (!r.meshes.length) throw new Error("No solid or surface geometry in this file.");
  const same = (a: Color | null | undefined, b: Color | undefined) => !a || (!!b && a.every((v, i) => Math.abs(v - b[i]) < 1e-4));
  return {
    root: r.root ?? { name: "", meshes: r.meshes.map((_, i) => i), children: [] },
    meshes: r.meshes.map((m) => ({
      name: m.name ?? "",
      color: m.color,
      position: Float32Array.from(m.attributes.position.array),
      normal: m.attributes.normal && Float32Array.from(m.attributes.normal.array),
      index: Uint32Array.from(m.index.array),
      faces: (m.brep_faces ?? []).flatMap((f) => (same(f.color, m.color) ? [] : [{ first: f.first, last: f.last, color: f.color! }])),
    })),
  };
}
