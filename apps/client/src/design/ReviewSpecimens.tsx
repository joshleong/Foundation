/**
 * The design page's review card (2026-12-06): panels/ReviewView.tsx with a made-up review from Creation (its shots and
 * notes, some from Creation and some left here), at 680 and 380 px, then a viewer's. No film: the design page
 * draws the well a card shows until its film loads.
 */

import type { ReviewDoc, ReviewEvent } from "@foundation/protocol";
import { ReviewFace } from "../panels/ReviewView";

const REVIEW: ReviewDoc = {
  source: "creation",
  reviewId: "rev_specimen",
  title: "Studio walk-through",
  round: "v3",
  seconds: 42,
  fps: 30,
  shots: [
    { index: 0, start: 0, end: 6, app: "studio", label: "Title · Creation studio" },
    { index: 1, start: 6, end: 18, app: "board", label: "Board · media at two depths" },
    { index: 2, start: 18, end: 30, app: "twin", label: "Twin · roof trusses" },
    { index: 3, start: 30, end: 42, app: "dream", label: "Dream · a round of renders" },
  ],
};

const josh = { name: "Josh", id: "u_josh" };
const mira = { name: "Mira Chen", id: "u_mira" };
const kai = { name: "Kai", id: "u_kai" };

const EVENTS: ReviewEvent[] = [
  { kind: "note", id: "e1", note: "n1", at: 7.4, shot: 1, text: "The card opens before the wire lands: hold the cut half a second.", by: josh, on: "2026-12-05T21:10:00Z", via: "creation" },
  { kind: "note", id: "e2", note: "n2", at: 19.2, shot: 2, text: "Truss labels clip at the right edge.", by: josh, on: "2026-12-05T21:12:00Z", via: "creation" },
  { kind: "note", id: "e3", note: "n3", at: 33.8, shot: 3, text: "Too dark in night: lift the renders a stop.", by: mira, on: "2026-12-06T09:02:00Z", via: "foundation" },
  { kind: "note", id: "e4", note: "n4", at: 2.1, shot: 0, text: "Title holds long enough now.", by: josh, on: "2026-12-05T21:09:00Z", via: "creation" },
  { kind: "status", id: "s1", note: "n2", status: "to_fix", by: mira, on: "2026-12-06T09:00:00Z", via: "foundation" },
  { kind: "status", id: "s2", note: "n4", status: "resolved", by: kai, on: "2026-12-06T09:20:00Z", via: "foundation" },
];

function Card({ width, height, viewer, children }: { width: number; height: number; viewer?: boolean; children: React.ReactNode }) {
  return (
    <div data-specimen={viewer ? "viewer" : undefined} style={{ width, height, background: "var(--color-raise)", borderRadius: "var(--radius-card)", boxShadow: "var(--shadow-sheet)", overflow: "hidden" }}>
      {children}
    </div>
  );
}

export function ReviewSpecimens() {
  return (
    <div data-design-reviews style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-5)", alignItems: "flex-start" }}>
      <Card width={680} height={760}>
        <ReviewFace review={REVIEW} events={EVENTS} at={19.2} />
      </Card>
      <Card width={380} height={760}>
        <ReviewFace review={REVIEW} events={EVENTS} at={7.4} />
      </Card>
      <Card width={380} height={520} viewer>
        <ReviewFace review={{ ...REVIEW, title: "Studio walk-through · viewer" }} events={EVENTS} readOnly at={0} />
      </Card>
    </div>
  );
}
