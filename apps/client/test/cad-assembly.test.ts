import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { assemblyFrom, grown, pulled, saysSomething } from "../src/cad/assembly";
import { ballOf } from "../src/cad/camera";
import { sideCallouts } from "../src/cad/callouts";
import { oduModel } from "../src/design/oduModel";

test("bodies are the parts a person would name", () => {
  const a = assemblyFrom(oduModel());
  const names = a.parts.map((p) => p.name);
  assert.ok(names.includes("Coil") && !names.some((n) => /fin/.test(n)), "26 fins are one coil");
  assert.ok(names.includes("Fan blades"));
  assert.equal(a.parts.find((p) => p.name === "PF-1003")!.bodies.length, 7, "the ring and its spokes are one part");
  assert.ok(names.includes("Cabinet top") && names.includes("Cabinet left"), "panels with names of their own stay apart");
  assert.equal(a.of.size, a.parts.reduce((n, p) => n + p.bodies.length, 0));
});

test("made-up names say nothing, and a body without one takes its group's", () => {
  for (const n of ["", "mesh_12", "Object.003", "Solid 4", "12"]) assert.equal(saysSomething(n), false, n);
  for (const n of ["PF-1003", "Cabinet", "M5 bolt", "Body panel"]) assert.equal(saysSomething(n), true, n);
  const g = new THREE.Group();
  const hub = new THREE.Group();
  hub.name = "Hub";
  const box = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  const a = box(), b = box();
  a.name = "mesh_1";
  hub.add(a);
  g.add(hub, b);
  const made = assemblyFrom({ object: g, units: "mm", ball: { centre: [0, 0, 0], radius: 1 } });
  assert.deepEqual(made.parts.map((p) => p.name), ["Hub", "Part 1"]);
});

test("pulled apart, every part is inside the grown ball and none that shares the middle stays on another", () => {
  const m = oduModel();
  const a = assemblyFrom(m);
  const r = ballOf(grown(m.box, a.spread, 1)).radius;
  for (const p of a.parts) {
    const b = ballOf(p.box);
    const d = Math.hypot(...b.centre.map((v, i) => v + p.away[i] - m.ball.centre[i]));
    assert.ok(d + b.radius <= r * 1.0001, p.name);
  }
  const ring = (s: number) => ({ box: { min: [-s, -s, -s] as [number, number, number], max: [s, s, s] as [number, number, number] } });
  const away = pulled([ring(1), ring(3), ring(2)], { centre: [0, 0, 0], radius: 5 }, 2);
  assert.deepEqual(away[1], [0, 0, 0], "the biggest stays");
  assert.equal(new Set(away.map((v) => v[2])).size, 3);
});

test("a side's labels keep the order of what they name, inside the view, and the rest are counted", () => {
  const all = Array.from({ length: 12 }, (_, i) => ({ key: String(i), it: i, ax: 20, ay: 30 + ((i * 37) % 100), rank: i }));
  const { list, more } = sideCallouts(all, { w: 400, h: 200, labelH: 24, perSide: 9 });
  assert.equal(list.length + more, 12);
  assert.ok(more > 0);
  for (let i = 1; i < list.length; i++) {
    assert.ok(list[i].ay >= list[i - 1].ay && list[i].ly >= list[i - 1].ly + 24);
  }
  assert.ok(list[0].ly >= 8 && list.at(-1)!.ly + 24 <= 192.01);
  assert.ok(list.some((c) => c.it === 0), "the one that matters most stays");
});
