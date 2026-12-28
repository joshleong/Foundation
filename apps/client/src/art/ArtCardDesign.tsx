/**
 * The art card on #/design (2026-12-25): the same faces the games' grids draw, with made-up drawings and nothing sent.
 */

import type { ArtItem, ArtVerdict } from "@foundation/protocol";
import HARBOUR from "./demo/harbour.svg?url";
import TOWER from "./demo/tower.svg?url";
import { ArtBookFace, ArtFace, ArtGroupBar, TellLine } from "../panels/ArtCardView";

const item = (more: Partial<ArtItem>): ArtItem => ({ id: "harbour", kind: "picture", title: "Harbour at first light", say: "", group: "", made: "2026-01-01T00:00:00.000Z", v: "1", no: "", type: "image/svg+xml", size: 1, small: true, verdict: "", note: "", by: "", at: "", ...more });
const said = (verdict: ArtVerdict, note = "") => ({ verdict, note, by: "Ada", at: new Date(Date.now() - 12 * 60_000).toISOString() });
const no = async () => false;

const STATES: Array<{ name: string; art?: string; face: Omit<Parameters<typeof ArtFace>[0], "file" | "sight"> & { sight?: "far" | "near" } }> = [
  { name: "Just came in", face: { item: item({}), isNew: true } },
  { name: "Approved, with a note", face: { item: item(said("approved", "Ada: The light is right. Keep the tower low.")) } },
  { name: "Disapproved", art: TOWER, face: { item: item({ title: "Watchtower, third try", ...said("disapproved") }) } },
  { name: "Asking for a redraw", art: TOWER, face: { item: item({ title: "Watchtower" }), foot: <TellLine redraw inert about="Puts it in the game's queue. Painting starts there." onSend={no} /> } },
  { name: "A film, collected", face: { item: item({ kind: "film", title: "Walking the quay", ...said("redraw", "Slower at the turn.") }), picked: true } },
  { name: "From far off", face: { item: item(said("approved")), sight: "far" } },
  { name: "Its art book closed", face: { item: item({}), lost: true } },
];

const COUNTS = { picture: 332, film: 7, model: 133 };

export function ArtCardDemo() {
  return (
    <div className="art-demo" data-design="art-card">
      {[380, 260].map((w) =>
        STATES.map((s) => (
          <figure key={`${s.name}-${w}`} className={w === 260 ? "is-narrow" : undefined}>
            <div className="art-demo-card">
              <ArtFace sight="near" file={() => s.art ?? HARBOUR} {...s.face} />
            </div>
            <figcaption>
              {s.name} · {w}
            </figcaption>
          </figure>
        )),
      )}
      <figure>
        <div className="art-demo-card">
          <ArtBookFace
            book="frontier"
            live={{ state: { id: "frontier", name: "Frontier", grid: "", state: "live", seen: 1, counts: COUNTS, waiting: { picture: 272, film: 0, model: 109 }, redraw: "" }, items: new Map([["a", item({})], ["b", item(said("approved"))], ["c", item({})]]), loaded: true, failed: null }}
            onMore={async () => 0}
          />
        </div>
        <figcaption>The book itself</figcaption>
      </figure>
      <ArtGroupBar names={["Harbour at first light", "Watchtower", "Walking the quay", "Crane"]} inert onAnswer={no} />
    </div>
  );
}
