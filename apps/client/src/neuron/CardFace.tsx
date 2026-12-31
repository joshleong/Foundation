/**
 * A card as itself, in small (2026-12-30, Josh: "better visualize the inputs and outputs and the real cards or other
 * primitives it's going to"): a note is its words, a table its rows, a picture the picture, a page its last picture, a
 * system what it holds now. The same face stands at the far end of a road and in the plan at the centre, so a card is
 * known by sight wherever it is met. Read-only; nothing is fetched but the pictures the grid shows.
 */

import { useFileSrc } from "../lib/fileSrc";
import { peek, ValueSample } from "../shell/flowPeek";
import type { NeuronFace } from "./model";

const ROWS = 5;
const COLS = 4;

function Picture({ src, width }: { src: string; width: number }) {
  const url = useFileSrc(src || null, true, { width });
  return url ? <img src={url} alt="" draggable={false} decoding="async" /> : null;
}

/** is there anything of the card's own to show, beyond its name */
export function hasFace(f: NeuronFace | undefined): f is NeuronFace {
  if (!f) return false;
  const p = f.primitive;
  if (f.picture) return true;
  if (p.kind === "note") return !!p.text.trim();
  if (p.kind === "table") return p.columns.length > 0;
  if (p.kind === "map") return p.places.length > 0 || !!p.source;
  if (p.kind === "media") return p.pictures.length > 0;
  return p.holds.length > 0;
}

export function CardFace({ face }: { face: NeuronFace }) {
  const p = face.primitive;
  if (face.picture)
    return (
      <span className="card-face is-picture" data-card-face="page">
        <Picture src={face.picture} width={480} />
      </span>
    );
  if (p.kind === "note")
    return (
      <span className="card-face is-note" data-card-face="note">
        {p.text.trim().slice(0, 600).replace(/^#{1,6} +|\*\*|__/gm, "")}
      </span>
    );
  if (p.kind === "table") {
    const cols = p.columns.slice(0, COLS);
    return (
      <span className="card-face is-table" data-card-face="table" data-cols={cols.length}>
        {cols.map((c, i) => (
          <b key={i}>{c.name}</b>
        ))}
        {p.body.slice(0, ROWS).flatMap((r, ri) => cols.map((_, ci) => <span key={`${ri},${ci}`}>{(r[ci] ?? "").replace(/^(?:img|file)::(.*?)::.*$/, "$1")}</span>))}
      </span>
    );
  }
  if (p.kind === "map")
    return (
      <span className="card-face is-map" data-card-face="map">
        {p.places.slice(0, 5).map((x) => (
          <span key={x.id}>
            <i aria-hidden>◍</i> {x.name}
          </span>
        ))}
        {p.source && <span>the pins of {p.source.name}</span>}
      </span>
    );
  if (p.kind === "media" && p.pictures.length)
    return (
      <span className="card-face is-picture" data-card-face={p.pictures.length > 1 ? "pile" : "picture"}>
        <Picture src={p.pictures[p.at]?.src ?? ""} width={480} />
        {p.pictures.length > 1 && <span className="card-face-count">{p.pictures.length}</span>}
      </span>
    );
  if (p.kind === "panel" && p.holds.length)
    return (
      <span className="card-face is-holds" data-card-face="holds">
        <ValueSample value={p.holds[0].value} compact />
      </span>
    );
  return (
    <span className="card-face is-bare" data-card-face="bare">
      {p.kind === "panel" ? p.facts.slice(0, 2).join(" · ") || "nothing on its ports yet" : "nothing in it yet"}
    </span>
  );
}

/** a system's or an app's own values, each under the port it stands on: what the card is good for, when it has no picture */
export function Holds({ holds }: { holds: Array<{ name: string; type: string; value: unknown }> }) {
  return (
    <div className="neuron-holds" data-neuron-holds={holds.length}>
      {holds.map((h) => (
        <section key={h.name}>
          <span className="neuron-holds-head">
            <b>{h.name}</b> {peek(h.value)}
          </span>
          <ValueSample value={h.value} />
        </section>
      ))}
    </div>
  );
}
