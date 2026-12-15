/**
 * #/design: an outdoor unit drawn from plain solids, each body named by the demo parts table's part number
 * (ChecklistDemo.tsx DEMO_PARTS), so the checklist's model pane has something to light with no file and no company CAD.
 * Millimetres, y up, as a glTF stands: a cabinet 900 wide, 640 tall and 340 deep, its fan behind a grille on the front.
 */
import * as THREE from "three";
import { material, measure, type Model } from "../cad/model";

function body(name: string, geo: THREE.BufferGeometry, at: [number, number, number], turn?: [number, number, number]): THREE.Mesh {
  const m = new THREE.Mesh(geo, material());
  m.name = name;
  m.position.set(...at);
  if (turn) m.rotation.set(...turn);
  return m;
}

export function oduModel(): Model {
  const unit = new THREE.Group();
  unit.name = "Outdoor unit";
  const W = 900, H = 640, D = 340, T = 6;
  // the cabinet: top, sides and back as one part, the base pan its own
  const cabinet = new THREE.Group();
  cabinet.name = "Cabinet";
  cabinet.add(
    body("Cabinet top", new THREE.BoxGeometry(W, T, D), [0, H - T / 2, 0]),
    body("Cabinet left", new THREE.BoxGeometry(T, H, D), [-W / 2 + T / 2, H / 2, 0]),
    body("Cabinet right", new THREE.BoxGeometry(T, H, D), [W / 2 - T / 2, H / 2, 0]),
    body("Cabinet front", new THREE.BoxGeometry(W - 560, H, T), [W / 2 - 170, H / 2, D / 2 - T / 2]),
  );
  unit.add(cabinet);
  unit.add(body("PF-1006", new THREE.BoxGeometry(W, 14, D + 20), [0, 7, 0]));
  // the coil wrapped round the back, behind its cover
  const coil = new THREE.Group();
  coil.name = "Coil";
  for (let i = 0; i < 26; i++) coil.add(body(`Coil fin ${i + 1}`, new THREE.BoxGeometry(1.5, H - 60, 30), [-W / 2 + 40 + i * 22, H / 2, -D / 2 + 40]));
  unit.add(coil);
  unit.add(body("PF-1008", new THREE.BoxGeometry(W - 20, H - 40, 4), [0, H / 2, -D / 2 + 2]));
  // the fan: its motor on a bracket, its blades, the grille in front
  unit.add(body("PF-1001", new THREE.CylinderGeometry(55, 55, 90, 32), [-110, H / 2, 20], [Math.PI / 2, 0, 0]));
  const blades = new THREE.Group();
  blades.name = "Fan blades";
  for (let i = 0; i < 3; i++) {
    const blade = body(`Blade ${i + 1}`, new THREE.BoxGeometry(230, 70, 6), [0, 0, 0], [0.35, 0, 0]);
    const arm = new THREE.Group();
    arm.rotation.z = (i * 2 * Math.PI) / 3;
    blade.position.x = 140;
    arm.add(blade);
    blades.add(arm);
  }
  blades.position.set(-110, H / 2, 80);
  unit.add(blades);
  unit.add(body("PF-1003", new THREE.TorusGeometry(250, 8, 10, 64), [-110, H / 2, D / 2 + 4]));
  const spokes = new THREE.Group();
  spokes.name = "PF-1003";
  for (let i = 0; i < 6; i++) spokes.add(body(`Grille ring ${i + 1}`, new THREE.TorusGeometry(40 + i * 38, 2.5, 6, 48), [-110, H / 2, D / 2 + 4]));
  unit.add(spokes);
  // the compressor, and the electrical box above it: board, terminal block, fuse holder, gland, harness
  unit.add(body("Compressor", new THREE.CylinderGeometry(70, 70, 260, 32), [300, 150, -10]));
  unit.add(body("Electrical box", new THREE.BoxGeometry(200, 150, 70), [300, H - 120, 90]));
  unit.add(body("PF-1004", new THREE.BoxGeometry(170, 120, 6), [300, H - 120, 128]));
  unit.add(body("PF-1002", new THREE.BoxGeometry(90, 26, 30), [270, H - 220, 140]));
  unit.add(body("PF-1007", new THREE.CylinderGeometry(12, 12, 60, 16), [370, H - 220, 140], [0, 0, Math.PI / 2]));
  unit.add(body("PF-1005", new THREE.CylinderGeometry(16, 16, 22, 20), [W / 2 + 4, 110, 90], [0, 0, Math.PI / 2]));
  const path = new THREE.CatmullRomCurve3([new THREE.Vector3(270, H - 235, 140), new THREE.Vector3(300, 300, 150), new THREE.Vector3(380, 140, 120), new THREE.Vector3(W / 2 - 10, 110, 90)]);
  unit.add(body("PF1009", new THREE.TubeGeometry(path, 48, 7, 8), [0, 0, 0]));
  unit.updateMatrixWorld(true);
  return measure(unit, "as exported");
}
