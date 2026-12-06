import { useEffect, useState } from "react";
import * as THREE from "three";
import { isNight } from "@foundation/ui";
import { material, stage, type Model } from "../cad/model";
import { CAD_LOOKS, setCadFacts, useCadLook, type CadLook } from "../cad/look";
import { FileTray } from "../panels/FileTray";
import type { PanelMeta } from "../state/store";

/**
 * A CAD card on `#/design` ("Using a card"): the part drawn in each of its looks (cad/look.ts), and the card
 * with its chrome out, the bar above it and its tray under it (panels/FileTray.tsx), the same classes and the
 * same tray the grid's cards wear. The part is made here (a flanged hub), so the page needs no file.
 */

/** a hub on a flange with four bolt bosses and three ribs, in millimetres */
function hub(): Model {
  const g = new THREE.Group();
  const mat = material();
  const add = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    g.add(m);
  };
  add(new THREE.CylinderGeometry(42, 42, 8, 64), 0, 4, 0);
  add(new THREE.CylinderGeometry(18, 20, 34, 48), 0, 25, 0);
  add(new THREE.TorusGeometry(12, 2.2, 12, 48), 0, 42, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(new THREE.CylinderGeometry(5.5, 5.5, 12, 24), Math.cos(a) * 32, 6, Math.sin(a) * 32);
  }
  for (let i = 0; i < 3; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(22, 18, 3), mat);
    const a = (i / 3) * Math.PI * 2;
    rib.position.set(Math.cos(a) * 26, 15, Math.sin(a) * 26);
    rib.rotation.y = -a;
    g.add(rib);
  }
  let triangles = 0;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) triangles += (m.geometry.index?.count ?? 0) / 3;
  });
  // CAD is Z-up: the stage stands a millimetre model upright, so lay it on its back here
  g.rotation.x = Math.PI / 2;
  const holder = new THREE.Group();
  holder.add(g);
  return { object: holder, triangles: Math.round(triangles), size: new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3()), units: "mm" };
}

const DEMO_ID = "design-cad-hub";
const DEMO_PANEL = { id: DEMO_ID, name: "Rim hub.step", panel: "file", url: "/foundation.svg", mime: "model/step", ports: [], sectionId: "", x: 0, y: 0, w: 420, h: 300, float: false } as unknown as PanelMeta;

function useStills(w: number, h: number): Partial<Record<CadLook, string>> {
  const [stills, setStills] = useState<Partial<Record<CadLook, string>>>({});
  useEffect(() => {
    const m = hub();
    setCadFacts(DEMO_ID, { size: { x: m.size.x, y: m.size.y, z: m.size.z }, units: m.units, triangles: m.triangles });
    const out: Partial<Record<CadLook, string>> = {};
    for (const l of CAD_LOOKS) {
      const v = stage(m, w, h, isNight(), l.id);
      out[l.id] = v.still();
      v.dispose();
    }
    setStills(out);
  }, [w, h]);
  return stills;
}

export function CadLooksDemo() {
  const stills = useStills(420, 300);
  const look = useCadLook(DEMO_ID);
  return (
    <div className="adapt-row" data-cad-looks>
      <div className="oncall-cell is-file-demo">
        <div className="frame-anchor chrome-bar chrome-demo oncall-static bar-rise has-tray is-hover" style={{ width: 420 }}>
          <div className="frame-card panel-card kind-file ctx-active">
            <div className="frame-header">
              <div className="grip mini">
                <span />
                <span />
              </div>
              <span className="frame-title">▣  Rim hub</span>
              <div className="header-actions">
                <button className="icon-btn" aria-label="Full screen" data-tip="Full screen">
                  ⤢
                </button>
                <button className="icon-btn float-btn" aria-label="Float freely" data-tip="Float freely">
                  ⌗
                </button>
                <button className="icon-btn is-remove" aria-label="Remove" data-tip="Remove">
                  ✕
                </button>
              </div>
            </div>
            <div className="frame-body panel-body panel-file">
              <div className="panel-inner" style={{ height: 300 }}>
                <div className="file-preview">
                  <div className="cad-card is-model">
                    <div className="cad-view">
                      <div className="cad-stage">{stills[look] && <img src={stills[look]} alt="Rim hub in 3D" draggable={false} />}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="frame-tray">
              <FileTray panel={DEMO_PANEL} />
            </div>
          </div>
        </div>
        <div className="effect-label">Pointer on a CAD card: the bar slides up out of its top edge, the tray down out of its foot, and nothing in the card moves. The tray says what the part is, switches how it is drawn, and holds what can be done with it, each with its icon and a line on what happens. One ring goes round all three</div>
      </div>
      {CAD_LOOKS.map((l) => (
        <div key={l.id} className="oncall-cell is-look-demo">
          <div className="cad-stage cad-look-still">{stills[l.id] && <img src={stills[l.id]} alt={`Rim hub, ${l.label}`} draggable={false} />}</div>
          <div className="effect-label">
            <b>{l.label}</b>: {l.tip}
          </div>
        </div>
      ))}
    </div>
  );
}
