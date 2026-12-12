/**
 * #/design: a checklist card (ChecklistView.tsx): certification rules and checks as a stack of cards, in every state,
 * at 440 and 320, and as a viewer sees it. Specimens only: presses change this page's copy, nothing is sent.
 */
import { useState } from "react";
import { checkRowsFrom, type CheckItem, type CheckState } from "@foundation/protocol";
import { ChecklistFace } from "../panels/ChecklistView";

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
  ["Part", "Name", "Kind", "Critical", "UL file", "Flame rating", "Datasheet"],
  ["PF-1001", "Fan motor", "Motor", "Yes", "E100231", "—", "yes"],
  ["PF-1002", "Terminal block", "Electrical", "Yes", "", "V-0", "yes"],
  ["PF-1003", "Front grille", "Plastic", "No", "", "HB", ""],
  ["PF-1004", "Control board", "Electrical", "Yes", "E200417", "V-0", "yes"],
  ["PF-1005", "Cable gland", "Plastic", "Yes", "E300112", "V-2", "yes"],
  ["PF-1006", "Base pan", "Sheet metal", "No", "", "—", "yes"],
  ["PF-1007", "Fuse holder", "Electrical", "Yes", "E100988", "V-0", ""],
  ["PF-1008", "Coil cover", "Plastic", "No", "", "V-1", "yes"],
  ["PF1009", "Wire harness", "Electrical", "Yes", "E401551", "V-0", "yes"],
];
const ul = { label: "Standards · UL 60335-2-40", url: "https://partform.example/standards" };
export const DEMO_FLOW: CheckItem[] = [
  { id: "r1", kind: "rule", group: "UL 60335-2-40 · critical components", title: "Every critical component is UL recognised for how it is used.", scope: { column: "Critical", is: ["Yes"] }, source: ul, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "t1", kind: "check", verifies: "r1", title: "It has a UL file number on record.", test: { column: "UL file", op: "present" }, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "t2", kind: "check", verifies: "r1", title: "Its datasheet is on file.", test: { column: "Datasheet", op: "present" }, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "r2", kind: "rule", group: "UL 94 · flammability", title: "Plastics in the unit are V-1 or better.", scope: { column: "Kind", is: ["Plastic"] }, source: ul, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "t3", kind: "check", verifies: "r2", title: "Its flame rating is V-0 or V-1.", test: { column: "Flame rating", op: "one_of", value: "V-0, V-1" }, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "t4", kind: "check", verifies: "r2", title: "Burn-test kits go to the lab with the sample list.", detail: "Checked by hand when the kit ships.", state: "pass", by: ada, at: NOW - 3 * 3600_000, addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "r3", kind: "rule", group: "Part numbering", title: "Part numbers follow PF- and four digits.", source: ul, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "t5", kind: "check", verifies: "r3", title: "Its number matches PF-0000.", test: { column: "Part", op: "matches", value: "^PF-\\d{4}$" }, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
  { id: "r4", kind: "rule", group: "Part numbering", title: "A change to a listed part reopens its programme.", appliesTo: "listed parts", source: ul, state: "open", addedBy: tern, addedAt: NOW - 86_400_000 },
];

function Flow({ width, height = 980, readOnly }: { width: number; height?: number; readOnly?: boolean }) {
  const [items, setItems] = useState(DEMO_FLOW);
  const set = (id: string, state: CheckState) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, state, by: ada, at: NOW } : x)));
  return (
    <div style={{ width, height, borderRadius: "var(--radius-card)", background: "var(--color-abyss)", boxShadow: "0 0 0 1px var(--color-line)", overflow: "hidden" }} data-design-checklist-flow={width}>
      <ChecklistFace
        items={items}
        from={{ label: "Airform BOM · Standards", url: src.url }}
        arrived={checkRowsFrom(DEMO_PARTS)}
        source={{ name: "Registered parts", how: "live from PartForm" }}
        readOnly={readOnly}
        now={NOW}
        onState={set}
      />
    </div>
  );
}

/** #/design: the checklist as rules splitting into their tests, run on an invented parts table */
export function ChecklistFlowDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
      <Flow width={900} />
      <Flow width={420} height={1300} readOnly />
    </div>
  );
}

export function ChecklistDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
      <Live width={440} />
      <Live width={320} />
      <Live width={320} readOnly />
    </div>
  );
}
