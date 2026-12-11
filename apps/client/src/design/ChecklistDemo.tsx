/**
 * #/design: a checklist card (ChecklistView.tsx): certification rules and checks as a stack of cards, in every state,
 * at 440 and 320, and as a viewer sees it. Specimens only: presses change this page's copy, nothing is sent.
 */
import { useState } from "react";
import type { CheckItem, CheckState } from "@foundation/protocol";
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

export function ChecklistDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
      <Live width={440} />
      <Live width={320} />
      <Live width={320} readOnly />
    </div>
  );
}
