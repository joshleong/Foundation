/** A STEP file as a model (cad/model.ts): the assembly's names, and each face in its own colour. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Mesh, MeshStandardMaterial } from "three";
import { fromSolids } from "../src/cad/model";

const tri = (n: number) => ({ position: new Float32Array(n * 9), index: Uint32Array.from({ length: n * 3 }, (_, i) => i) });

test("parts keep the names the checklist lights them by, inside the groups they stand in", () => {
  const g = fromSolids({ meshes: [{ name: "PF-1002", ...tri(1), faces: [] }, { name: "", ...tri(1), faces: [] }], root: { name: "ODU", meshes: [1], children: [{ name: "Terminal box", meshes: [0], children: [] }] } });
  assert.equal(g.name, "ODU");
  assert.deepEqual(g.children.map((c) => c.name), ["", "Terminal box"]);
  assert.equal(g.getObjectByName("PF-1002")?.parent?.name, "Terminal box");
});

test("a face with a colour of its own is drawn in it, and every triangle is drawn once", () => {
  const g = fromSolids({ meshes: [{ name: "a", color: [1, 1, 1], ...tri(6), faces: [{ first: 1, last: 2, color: [1, 0, 0] }, { first: 4, last: 4, color: [1, 0, 0] }] }], root: { name: "", meshes: [0], children: [] } });
  const m = g.children[0] as Mesh;
  assert.equal((m.material as MeshStandardMaterial[]).length, 2);
  assert.deepEqual(m.geometry.groups.map((x) => [x.start / 3, x.count / 3, x.materialIndex]), [[0, 1, 0], [1, 2, 1], [3, 1, 0], [4, 1, 1], [5, 1, 0]]);
});
