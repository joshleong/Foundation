/**
 * #/design: a checklist card (ChecklistView.tsx): certification rules and checks as a stack of cards, in every state,
 * at 440 and 320, and as a viewer sees it. Specimens only: presses change this page's copy, nothing is sent.
 */
import { useState } from "react";
import { checkRowsFrom, type CheckItem, type CheckState, type GridFact } from "@foundation/protocol";
import { ChecklistFace } from "../panels/ChecklistView";
import { oduModel } from "./oduModel";

const NOW = Date.UTC(2026, 11, 10, 20, 0);
const tern = { name: "Tern", id: null, kind: "agent" as const };
const ada = { name: "Ada Lovelace", id: "u_ada", kind: "person" as const };
const src = { label: "PartForm · Standards", url: "https://partform.apps.normallab.co/standards" };
const SAMPLE: CheckItem[] = [
  { id: "c1", kind: "rule", group: "Critical parts", title: "Every critical part has a datasheet and a certificate on file before the programme is submitted.", appliesTo: "critical parts", source: src, state: "fail", note: "3 of 56 have none", by: ada, at: NOW - 2 * 3600_000, addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "c2", kind: "rule", group: "Critical parts", title: "A change to a listed part reopens the programme it is listed in.", appliesTo: "listed parts", source: src, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "c3", kind: "check", group: "UL 60335-2-40", title: "Refrigerant type and charge are stated on the nameplate.", appliesTo: "A7 outdoor unit", detail: "Read the nameplate drawing; R32, charge in kg to one decimal.", source: src, state: "pass", by: ada, at: NOW - 20 * 60_000, addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "c4", kind: "check", group: "UL 60335-2-40", title: "Burn-test kits (UL 94) are sent to the lab with their sample list.", appliesTo: "silicone parts", source: src, state: "na", note: "no silicone in A8", by: tern, at: NOW - 5 * 3600_000, addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "c5", kind: "rule", group: "Naming", title: "Part names use the approved nouns and modifiers, noun first.", appliesTo: "every part", source: src, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
];

function Live({ width, readOnly }: { width: number; readOnly?: boolean }) {
  const [items, setItems] = useState(SAMPLE);
  const set = (id: string, state: CheckState) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, state, by: ada, at: NOW } : x)));
  return (
    <div style={{ width, height: 600, borderRadius: "var(--radius-card)", background: "var(--color-abyss)", boxShadow: "0 0 0 1px var(--color-line)", overflow: "hidden" }} data-design-checklist={width}>
      <ChecklistFace
        items={items}
        from={{ label: "Airform BOM · Standards", url: src.url }}
        readOnly={readOnly}
        now={NOW}
        onState={set}
        onAdd={(kind, title) => setItems((xs) => [...xs, { id: `n${xs.length}`, kind, title, state: "open", addedBy: ada, addedAt: NOW }])}
      />
    </div>
  );
}

/** an invented parts table: what a PartForm list looks like, none of it real */
export const DEMO_PARTS: string[][] = [
  ["Part", "Name", "Kind", "Critical", "UL file", "Flame rating", "RTI °C", "Dielectric kV", "Nameplate", "Datasheet"],
  ["PF-1001", "Fan motor", "Motor", "Yes", "E100231", "—", "130", "1.5", "yes", "yes"],
  ["PF-1002", "Terminal block", "Electrical", "Yes", "", "V-0", "105", "1.5", "", "yes"],
  ["PF-1003", "Front grille", "Plastic", "No", "", "HB", "60", "", "", ""],
  ["PF-1004", "Control board", "Electrical", "Yes", "E200417", "V-0", "130", "1.25", "yes", "yes"],
  ["PF-1005", "Cable gland", "Plastic", "Yes", "E300112", "V-2", "90", "", "", "yes"],
  ["PF-1006", "Base pan", "Sheet metal", "No", "", "—", "", "", "", "yes"],
  ["PF-1007", "Fuse holder", "Electrical", "Yes", "E100988", "V-0", "120", "1.5", "yes", ""],
  ["PF-1008", "Coil cover", "Plastic", "No", "", "V-1", "105", "", "", "yes"],
  ["PF1009", "Wire harness", "Electrical", "Yes", "E401551", "V-0", "105", "1.5", "yes", "yes"],
];
const ul = { label: "Airform Cert · UL 60335-2-40", url: "https://partform.example/standards" };
const by = { state: "open" as const, addedBy: tern, addedAt: NOW - 86_400_000 };
export const DEMO_FLOW: CheckItem[] = [
  { id: "r1", kind: "rule", clause: "UL 94 §8 · 60335-1 cl. 30", title: "Plastics in the unit are rated V-1 or better.", detail: "Enclosure and internal plastics near live parts self-extinguish within 30 s, with no flaming drips.", scope: { column: "Kind", is: ["Plastic"] }, source: ul, ...by },
  { id: "t1", kind: "check", verifies: "r1", title: "Its flame rating is V-0 or V-1.", test: { column: "Flame rating", op: "one_of", value: "V-0, V-1" }, ...by },
  { id: "t2", kind: "check", verifies: "r1", title: "Burn-test kits go to the lab with the sample list.", detail: "Checked by hand when the kit ships.", ...by, state: "pass", by: ada, at: NOW - 3 * 3600_000 },
  { id: "r2", kind: "rule", clause: "UL 60335-1 cl. 16.3", title: "Live parts withstand the dielectric strength test.", detail: "1.25 kV for one minute between live parts and accessible metal, with no breakdown.", scope: { column: "Kind", is: ["Electrical", "Motor"] }, source: ul, ...by },
  { id: "t3", kind: "check", verifies: "r2", title: "It is rated for at least 1.25 kV.", test: { column: "Dielectric kV", op: "at_least", value: "1.25" }, ...by },
  { id: "r3", kind: "rule", hazard: "heat", clause: "UL 746B · RTI", title: "Insulating materials are rated for the temperature they reach.", detail: "A critical part's relative thermal index is at or above the 105 °C it reaches in the heating test.", scope: { column: "Critical", is: ["Yes"] }, source: ul, ...by },
  { id: "t4", kind: "check", verifies: "r3", title: "Its RTI is at least 105 °C.", test: { column: "RTI °C", op: "at_least", value: "105" }, ...by },
  { id: "r4", kind: "rule", clause: "UL 60335-1 cl. 7.1", title: "Every electrical part carries its rating plate.", scope: { column: "Kind", is: ["Electrical"] }, source: ul, ...by },
  { id: "t5", kind: "check", verifies: "r4", title: "Its nameplate is on the drawing.", test: { column: "Nameplate", op: "is", value: "yes" }, ...by },
  { id: "r5", kind: "rule", hazard: "documents", clause: "UL 60335-2-40 cl. 24.1", title: "Every critical component is UL recognised for how it is used.", scope: { column: "Critical", is: ["Yes"] }, source: ul, ...by },
  { id: "t6", kind: "check", verifies: "r5", title: "It has a UL file number on record.", test: { column: "UL file", op: "present" }, ...by },
  { id: "t7", kind: "check", verifies: "r5", title: "Its datasheet is on file.", test: { column: "Datasheet", op: "present" }, ...by },
  { id: "r6", kind: "rule", title: "A change to a listed part reopens its programme.", appliesTo: "listed parts", source: ul, ...by },
];

function Flow({ width, height = 1240, readOnly, withModel }: { width: number; height?: number; readOnly?: boolean; withModel?: boolean }) {
  const [items, setItems] = useState(DEMO_FLOW);
  // each its own: a model stands in one scene at a time
  const [odu] = useState(() => (withModel ? { name: "Outdoor unit (drawn for #/design)", model: oduModel() } : undefined));
  const set = (id: string, state: CheckState) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, state, by: ada, at: NOW } : x)));
  return (
    <div style={{ width, height, borderRadius: "var(--radius-card)", background: "var(--color-abyss)", boxShadow: "0 0 0 1px var(--color-line)", overflow: "hidden" }} data-design-checklist-flow={withModel ? `model-${width}` : width}>
      <ChecklistFace
        items={items}
        from={{ label: "Airform BOM · Standards", url: src.url }}
        arrived={checkRowsFrom(DEMO_PARTS)}
        source={{ name: "Registered parts", how: "live from PartForm" }}
        readOnly={readOnly}
        now={NOW}
        onState={set}
        {...(withModel ? { model: { card: "design-odu", by: "Part" }, modelGiven: odu } : {})}
      />
    </div>
  );
}

/** #/design: the checklist as rules splitting into their tests, run on an invented parts table */
export function ChecklistFlowDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
      <Flow width={900} />
      <Flow width={420} height={1900} readOnly />
      <Flow width={1540} height={1240} withModel />
      <Flow width={760} height={1900} withModel readOnly />
    </div>
  );
}

/** next steps the grid answers (SPEC §0.77): two seen on the grid, three waiting */
const STEP_GRID: GridFact[] = [
  { kind: "table", name: "Registered parts", columns: ["Part", "Flame rating", "Open NC"], filled: ["Part"], empty: ["Open NC"] },
  { kind: "checklist", name: "UL rules and tests", model: true, modelName: "Airform S1 assembly.glb", rows: true },
];
const STEPS: CheckItem[] = [
  { id: "s1", kind: "check", for: "person", title: "Drop the ODU's CAD model on this grid, each part named by its part number.", when: { has: "cad", name: "ODU" }, state: "open", addedBy: tern, addedAt: NOW - 3_600_000 },
  { id: "s2", kind: "check", for: "agent", title: "Show the rules' parts in that model.", detail: "set_checklist_model on the UL checklist, by Part.", when: { has: "checklist", model: "ODU" }, state: "open", addedBy: tern, addedAt: NOW - 3_600_000 },
  { id: "s3", kind: "check", for: "agent", title: "Read the parts table's rows into the UL checklist.", when: { has: "checklist", rows: true }, state: "open", addedBy: tern, addedAt: NOW - 3_600_000 },
  { id: "s4", kind: "check", for: "person", title: "Add each part's flame rating from its UL yellow card.", when: { has: "table", name: "Registered parts", column: "Flame rating", filled: true }, state: "open", addedBy: tern, addedAt: NOW - 3_600_000 },
  { id: "s5", kind: "check", for: "anyone", title: "Close NC-12, NC-19 and NC-23.", when: { has: "table", column: "Open NC", empty: true }, state: "open", addedBy: tern, addedAt: NOW - 3_600_000 },
];

function Steps({ width }: { width: number }) {
  return (
    <div style={{ width, height: 640, borderRadius: "var(--radius-card)", background: "var(--color-abyss)", boxShadow: "0 0 0 1px var(--color-line)", overflow: "hidden" }} data-design-checklist-steps={width}>
      <ChecklistFace items={STEPS} grid={STEP_GRID} now={NOW} onState={() => {}} />
    </div>
  );
}

export function ChecklistDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
      <Steps width={440} />
      <Live width={440} />
      <Live width={320} />
      <Live width={320} readOnly />
    </div>
  );
}
