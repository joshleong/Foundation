/**
 * A checklist's parts in their model (panels/ChecklistModel.tsx, cad/partBodies.ts): a body stands for the part its
 * name or its group's names, a writer's tail for a repeat left off; what is lit is what the pick covers; the camera
 * frames the lit bodies (all of them when none), and a lone small part with room round it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { checkRowsFrom, partKey, partsLit, runChecklist, type CheckItem } from "@foundation/protocol";
import { bodiesOf, frameOf, litKey, middleOf } from "../src/cad/partBodies";

const box = (name: string, at: [number, number, number], size = 10) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size));
  m.name = name;
  m.position.set(...at);
  return m;
};

function unit() {
  const object = new THREE.Group();
  object.name = "Unit";
  const coil = new THREE.Group();
  coil.name = "05501-10386";
  coil.add(box("05501-10386_1", [0, 0, 0]), box("05501-10386_2", [20, 0, 0]));
  object.add(coil, box("05502-10074_1", [100, 0, 0], 40), box("S1 frame and housing_3", [0, 300, 0], 600), box("PF-1002.001", [-50, 0, 0], 4));
  return { object };
}

const who = { kind: "agent" as const, name: "Tern" };
const item = (x: Partial<CheckItem> & Pick<CheckItem, "id" | "kind" | "title">): CheckItem => ({ state: "open", addedBy: who, addedAt: 0, ...x });

test("a body stands for its part by its own name or its group's, a writer's repeat tail left off", () => {
  const bodies = bodiesOf(unit());
  assert.equal(bodies.length, 5);
  const coil = bodies.filter((b) => b.keys.includes(partKey("05501-10386")));
  assert.equal(coil.length, 2, "both coil bodies, by their group and by their own names");
  assert.ok(bodies.some((b) => b.keys.includes(partKey("PF-1002"))), "PF-1002.001 is PF-1002");
  assert.ok(bodies.every((b) => b.mesh.geometry.getAttribute("normal")), "a body without normals gets them");
  const lit = new Map([[partKey("05502-10074"), 1]]);
  assert.deepEqual(
    bodies.map((b) => litKey(b, lit)),
    [null, null, partKey("05502-10074"), null, null],
  );
});

test("what a rule lights, matched to the bodies, and the camera framing it", () => {
  const rows = checkRowsFrom([
    ["Part", "Name", "Kind", "MOP"],
    ["05501-10386", "ODU Coil", "Refrigerant", ""],
    ["05502-10074", "Compressor", "Refrigerant", "yes"],
    ["03301-10098", "Powerline filter", "Electrical", ""],
  ]);
  const items = [
    item({ id: "r", kind: "rule", title: "Pressure-bearing parts pass the strength test.", scope: { column: "Kind", is: ["Refrigerant"] } }),
    item({ id: "t", kind: "check", verifies: "r", title: "Its MOP covers R32.", test: { column: "MOP", op: "is", value: "yes" } }),
  ];
  const run = runChecklist(items, rows);
  const lit = partsLit(items, run, rows, "Part", { item: "r" });
  assert.deepEqual([...lit].map(([k, p]) => [k, p.tone]), [[partKey("05501-10386"), "fail"], [partKey("05502-10074"), "pass"]]);
  const bodies = bodiesOf(unit());
  const shown = bodies.filter((b) => litKey(b, lit));
  assert.equal(shown.length, 3, "two coil bodies and the compressor");
  const f = frameOf(shown, bodies);
  // the frame holds every lit body and not the housing far above
  for (const b of shown) for (const c of [b.box.min, b.box.max]) assert.ok(new THREE.Vector3(...f.at).distanceTo(c) <= f.radius + 1e-6);
  assert.ok(f.radius < 300, "the housing's 600 is not what is framed");
  // nothing lit: the whole unit
  const all = frameOf([], bodies);
  assert.ok(all.radius > 400);
  // a lone small part is framed with room round it, so the unit around it says where it is
  const lone = frameOf(bodies.filter((b) => b.keys.includes(partKey("PF-1002"))), bodies);
  assert.ok(lone.radius >= all.radius / 1.25 * 0.28 - 1e-6);
  assert.deepEqual(middleOf(bodies.filter((b) => b.keys.includes(partKey("05501-10386")))), [10, 0, 0]);
});
