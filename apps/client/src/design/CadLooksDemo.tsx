import { FileToolsButton } from "../components/ObjectFrame";
import { CardBar, CardButton, CardMore, CardPill, CardTray } from "../components/CardChrome";
import { ExpandGlyph } from "../components/Fullscreen";
import { useMemo, useState } from "react";
import * as THREE from "three";
import { cadNoteFrom, checkRowsFrom, modelRules, type CadNote } from "@foundation/protocol";
import { material, measure, type Model } from "../cad/model";
import { CadPreview } from "../cad/CadPreview";
import type { CadPaper } from "../cad/CadPaper";
import { CAD_LOOKS, setCadFacts, setCadLook, useCadLook, type CadLook } from "../cad/look";
import { HOME, ISO, type Cam } from "../cad/camera";
import { setCadHand, setCadView, type CadHand, type CadView } from "../cad/view";
import { holdCadRules } from "../cad/rules";
import { oduModel } from "./oduModel";
import { DEMO_FLOW, DEMO_PARTS } from "./ChecklistDemo";
import { holdCadNotes } from "../cad/notes";
import type { Cut } from "../cad/section";
import { cadTitle } from "../cad/CadTitle";
import { FileTray } from "../panels/FileTray";
import { useNear } from "./near";
import type { PanelMeta } from "../state/store";

/**
 * A CAD card on `#/design` ("Using a card"): the card in use at each width, cut open, and drawn on, with the same
 * classes, stage and tray the grid's cards wear, so each one turns, cuts and draws here; then the part in each of its
 * looks. The part is made here (a hub on a flange, with a bore down its middle), so the page needs no file.
 */

/** a hub on a flange with a bore, four bolt holes' bosses and three ribs, in millimetres, standing on Z */
export function hub(): Model {
  const g = new THREE.Group();
  const mat = material();
  const add = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, turn = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.z = turn;
    g.add(m);
  };
  /** a solid of revolution about Z, from its outline in (radius, height), closed */
  const turnedSolid = (outline: Array<[number, number]>, sides: number) => {
    const geo = new THREE.LatheGeometry([...outline, outline[0]].map(([r, h]) => new THREE.Vector2(r, h)), sides).toNonIndexed();
    geo.computeVertexNormals();
    return geo.rotateX(Math.PI / 2);
  };
  add(
    turnedSolid(
      [
        [9, 0],
        [42, 0],
        [42, 8],
        [20, 8],
        [18, 42],
        [12, 42],
        [12, 30],
        [9, 30],
      ],
      72,
    ),
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    add(new THREE.CylinderGeometry(5.5, 5.5, 6, 28).rotateX(Math.PI / 2), Math.cos(a) * 32, Math.sin(a) * 32, 10);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    add(new THREE.BoxGeometry(22, 3, 18), Math.cos(a) * 28, Math.sin(a) * 28, 15, a);
  }
  return measure(g, "mm");
}

const note = (n: Partial<CadNote> & Pick<CadNote, "id" | "points">): CadNote => cadNoteFrom({ kind: "ink", on: "surface", ink: "rose", from: [0.5, -0.6, 0.6], by: "Ada", at: 1, ...n })!;
/** a ring drawn round a boss, and two notes at points */
const ring = (x: number, y: number, r: number) => Array.from({ length: 25 }, (_, i) => [x + Math.cos(i / 3.9) * r * (1 + i * 0.004), y + Math.sin(i / 3.9) * r, 8.4]).flat();
const NOTES: CadNote[] = [
  note({ id: "a", points: ring(22.6, -22.6, 10) }),
  note({ id: "b", kind: "text", points: [32, -22, 8.4], text: "M5 here, not M4" }),
  note({ id: "c", kind: "text", ink: "blue", points: [-12, -8, 42.3], text: "Press fit for the bearing", by: "Bo", at: 2 }),
];

/** the ring round the boss carries words and a voice note (its clip is a stand-in: the design page plays nothing) */
const SAID: CadNote[] = [note({ id: "a", points: ring(22.6, -22.6, 10), text: "Thread this M5", voice: { fileId: "design-voice", ms: 12_000, mime: "audio/webm" } }), NOTES[2]];

interface Shown {
  id: string;
  w: number;
  h: number;
  label: string;
  look?: CadLook;
  paper?: CadPaper;
  cam?: Partial<Cam>;
  cut?: Cut;
  notes?: CadNote[];
  hand?: Partial<CadHand>;
  /** the title and the line under it */
  name?: string;
  subtitle?: string;
  view?: Partial<CadView>;
  /** the unit made of named parts, with an invented checklist on them, in place of the hub */
  unit?: boolean;
}
const UNIT = { unit: true, name: "Outdoor unit.glb", subtitle: "Two-tonne inverter, with an invented UL checklist" };
const CARDS: Shown[] = [
  { id: "design-cad-parts", w: 640, h: 440, ...UNIT, label: "A title and what it is, on the model. Its parts are named down the sides, in the tone its checklist puts them; the pill says how many fail. Press a part, or its name, to pick it: go to it, show it alone, or hide it.", view: { labels: true, rules: true }, hand: { part: "pf1004" } },
  { id: "design-cad-apart", w: 640, h: 440, ...UNIT, label: "Pulled apart with the slider, each part out from the middle by as far as it stands from it. The camera at the end of the line makes a picture that knows its parts.", view: { labels: true, apart: 0.7 }, hand: { open: "parts" }, cam: { yaw: -0.5, pitch: 0.3 } },
  { id: "design-cad-measure", w: 480, h: 340, label: "Measured between two points: it takes a corner within reach of the pointer, and says the length along each axis.", hand: { open: "measure", rule: [[-42, 0, 8], [42, 0, 8]] }, cam: { ...ISO }, subtitle: "Turned from 6061, 84 mm flange" },
  { id: "design-cad-560", w: 560, h: 340, paper: "yellow", label: "Read the file type, size and triangle count in the viewer. Choose how the part is drawn and the colour of its paper at the lower right." },
  { id: "design-cad-cut", w: 400, h: 300, paper: "blue", label: "A cut across X at 400 px. Drag the slider to move the cut or turn the part to inspect the hatched face.", cut: { axis: "x", at: 0.5, flip: false, fill: true }, cam: { yaw: -0.95, pitch: 0.4 }, hand: { open: "cut" } },
  { id: "design-cad-note", w: 400, h: 300, label: "Drawn on. The pen's line: draw, write at a point, move, rub out, turn; four inks. A stroke lies on the part and goes behind it as it turns; everyone on the grid sees it", notes: NOTES, cam: { ...ISO }, hand: { open: "note" } },
  { id: "design-cad-move", w: 480, h: 340, label: "A note picked with Move: drag it across at its depth, or Closer, Farther, Onto the part; give it words or a voice note (recorded on a press of Record, kept as an archived upload); rub it out. The stroke wears a rim of the accent while it is picked", notes: SAID, cam: { ...ISO }, hand: { open: "note", tool: "move", picked: "a" } },
  { id: "design-cad-260", w: 260, h: 220, label: "At 260 px, press the block to switch looks. The tools stay on one line.", notes: NOTES, cam: { ...ISO } },
  { id: "design-cad-260-cut", w: 260, h: 220, label: "260 px, cut across Z, in parallel: the turn and tilt steps wait for full screen, the rest of the gizmo stays", cut: { axis: "z", at: 0.62, flip: false, fill: true }, cam: { yaw: -0.6, pitch: 0.7, lens: 0 }, hand: { open: "cut" } },
];

function Card({ s, model }: { s: Shown; model: Model }) {
  const panel = useMemo(() => ({ id: s.id, name: s.name ?? "Rim hub.step", subtitle: s.subtitle, panel: "file", url: "/foundation.svg", mime: "model/step", ports: [], sectionId: "", x: 0, y: 0, w: s.w, h: s.h, float: false }) as unknown as PanelMeta, [s]);
  // the specimen is always the specimen: what was done to it last time isn't kept
  useMemo(() => {
    setCadView(s.id, { cam: { ...HOME, ...s.cam }, up: null, cut: s.cut ?? null, notesOff: false, apart: 0, hidden: [], labels: false, rules: false, ...s.view });
    setCadHand(s.id, { open: null, part: null, only: null, motion: null, rule: [], ...s.hand });
    if (s.unit) holdCadRules(s.id, { from: ["UL rules and tests"], lit: modelRules([{ items: DEMO_FLOW, arrived: checkRowsFrom(DEMO_PARTS), by: "Part" }]) });
    setCadLook(s.id, s.look ?? "cad");
    holdCadNotes(s.id, s.notes ?? []);
  }, [s]);
  const look = useCadLook(s.id);
  const [value, choose] = useState<CadPaper>(s.paper ?? "grey");
  const [ref, near] = useNear<HTMLDivElement>();
  return (
    <div ref={ref} className="oncall-cell is-file-demo" style={{ width: "fit-content" }} data-cad-demo={s.id}>
      <div className="frame-anchor chrome-bar chrome-demo oncall-static bar-rise has-tray" data-cad-paper={value} style={{ width: s.w }}>
        <div className="frame-card panel-card kind-file ctx-active">
          <CardBar title={cadTitle(panel.name)} grip={false} />
          <CardPill full={<CardButton className="fs-open" label="Full screen"><ExpandGlyph /></CardButton>}>
            <FileToolsButton open />
            <CardMore />
          </CardPill>
          <div className="frame-body panel-body panel-file">
            <div className="panel-inner card-fill" style={{ ["--h" as string]: `${s.h}px` }}>
              <div className="file-preview">
                <div className="cad-card is-model">
                  {near && <CadPreview url="" name={panel.name} panel={panel} look={look} paper={value} model={model} onFacts={(f) => setCadFacts(s.id, f)} />}
                </div>
              </div>
            </div>
          </div>
          <CardTray className="is-out">
            <FileTray panel={panel} paper={{ value, choose }} />
          </CardTray>
        </div>
      </div>
      <div className="effect-label" style={{ maxWidth: s.w }}>{s.label}</div>
    </div>
  );
}

function LookStill({ look, label, model }: { look: CadLook; label: string; model: Model }) {
  const [ref, near] = useNear<HTMLDivElement>();
  return (
    <div ref={ref} className="cad-look-still">
      {near && <CadPreview url="" name={`Rim hub, ${label}`} look={look} model={model} onFacts={() => {}} />}
    </div>
  );
}

export function CadLooksDemo() {
  // a part is in one scene at a time: each specimen has its own
  const parts = useMemo(() => CARDS.map((c) => (c.unit ? oduModel() : hub())), []);
  const looks = useMemo(() => CAD_LOOKS.map(() => hub()), []);
  return (
    <div className="adapt-row" data-cad-looks>
      {CARDS.map((s, i) => (
        <Card key={s.id} s={s} model={parts[i]} />
      ))}
      {CAD_LOOKS.map((l, i) => (
        <div key={l.id} className="oncall-cell is-look-demo">
          <LookStill look={l.id} label={l.label} model={looks[i]} />
          <div className="effect-label">{l.tip}</div>
        </div>
      ))}
    </div>
  );
}
