/**
 * The centre of a card's neuron view, drawn (centre.ts is its model): the card itself (a picture or a pile large, its
 * words under it), then what comes in on
 * its left and what leaves on its right, each named with its type, the shape of what is on it now and a sample.
 *
 * Josh, 2026-12-09: "the neuron view should always show the primitive at the center of the neuron view, to get an
 * idea of what the data is actually going to export and the type."
 *
 * Read-only: nothing here writes the board, and a viewer sees the same. Pictures are shown as the grid shows them
 * (useFileSrc), nothing else is fetched.
 */

import { useState } from "react";
import { isTicked, parsePlaceRaw, type ColumnType } from "@foundation/protocol";
import { useFileSrc } from "../lib/fileSrc";
import { toneOf } from "../shell/ports";
import type { NeuronCentre, NeuronGive, NeuronPrimitive } from "./centre";

const NOTE_LINES = 6;
const TABLE_COLS = 5;
const MAP_PLACES = 5;
const PILE = 3;

/** a cell, small, as its column's type draws it (protocol tablecells.ts) */
function Cell({ raw, type }: { raw: string; type: ColumnType }) {
  const img = /^img::(.*?)::/.exec(raw);
  if (img) return <span className="neuron-prim-chip">▣ {img[1]}</span>;
  const place = parsePlaceRaw(raw);
  if (place) return <span className="neuron-prim-chip">◍ {place.name}</span>;
  if (type === "checkbox") return <span aria-label={isTicked(raw) ? "ticked" : "not ticked"}>{isTicked(raw) ? "☑" : "☐"}</span>;
  return <>{raw}</>;
}

function Thumb({ src, name, onSize }: { src: string; name: string; onSize?: (w: number, h: number) => void }) {
  const url = useFileSrc(src || null, true, { width: 480 });
  return url ? <img src={url} alt={name} draggable={false} decoding="async" onLoad={(e) => onSize?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} /> : <span className="neuron-prim-blank" aria-label={name} />;
}

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function Primitive({ p, glyph, kindWord }: { p: NeuronPrimitive; glyph: string; kindWord: string }) {
  const [size, setSize] = useState<string | null>(null);
  if (p.kind === "note") {
    const lines = p.text.split("\n").filter((l, i, all) => l.trim() || (i > 0 && all[i - 1].trim()));
    return (
      <div className="neuron-prim is-note" data-neuron-prim="note">
        {p.text.trim() ? <p className="neuron-prim-words">{lines.slice(0, NOTE_LINES).join("\n")}</p> : <p className="neuron-prim-empty">No words yet.</p>}
        {lines.length > NOTE_LINES && <span className="neuron-prim-more">and {lines.length - NOTE_LINES} more lines</span>}
        {p.page && <span className="neuron-prim-more">a note page, shown here</span>}
      </div>
    );
  }
  if (p.kind === "table") {
    const cols = p.columns.slice(0, TABLE_COLS);
    if (!cols.length)
      return (
        <div className="neuron-prim is-table" data-neuron-prim="table">
          <p className="neuron-prim-empty">No cells filled yet.</p>
        </div>
      );
    return (
      <div className="neuron-prim is-table" data-neuron-prim="table">
        <table>
          <thead>
            <tr>
              {cols.map((c, i) => (
                <th key={i} data-neuron-col-type={c.type}>
                  <span>{c.name}</span>
                  <i>{c.type}</i>
                </th>
              ))}
              {p.columns.length > cols.length && <th>+{p.columns.length - cols.length}</th>}
            </tr>
          </thead>
          <tbody>
            {p.body.slice(0, 4).map((r, ri) => (
              <tr key={ri}>
                {cols.map((c, ci) => (
                  <td key={ci}>
                    <Cell raw={r[ci] ?? ""} type={c.type} />
                  </td>
                ))}
                {p.columns.length > cols.length && <td>…</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {p.rows > 4 && <span className="neuron-prim-more">and {p.rows - 4} more rows</span>}
      </div>
    );
  }
  if (p.kind === "map")
    return (
      <div className="neuron-prim is-map" data-neuron-prim="map">
        {p.places.length ? (
          <ul>
            {p.places.slice(0, MAP_PLACES).map((x) => (
              <li key={x.id}>
                <i aria-hidden>◍</i>
                <span>{x.name}</span>
                {x.address && <small>{x.address}</small>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="neuron-prim-empty">No places of its own yet.</p>
        )}
        {p.places.length > MAP_PLACES && <span className="neuron-prim-more">and {p.places.length - MAP_PLACES} more places</span>}
        {p.source && <span className="neuron-prim-more">and the pins of {p.source.name}</span>}
      </div>
    );
  if (p.kind === "media") {
    if (p.media === "image") {
      // the one that shows on top, the ones under it lying tilted (a pile), as on the grid
      const order = [p.at, ...p.pictures.map((_, i) => i).filter((i) => i !== p.at)].slice(0, PILE);
      return (
        <div className="neuron-prim is-picture" data-neuron-prim={p.pictures.length > 1 ? "pile" : "picture"} data-neuron-pile={p.pictures.length}>
          <div className="neuron-prim-pile">
            {[...order].reverse().map((i, k) => {
              const depth = order.length - 1 - k;
              return (
                <span key={i} className="neuron-prim-sheet" data-depth={depth}>
                  <Thumb src={p.pictures[i].src} name={p.pictures[i].name} onSize={depth === 0 ? (w, h) => setSize(`${w}×${h}`) : undefined} />
                </span>
              );
            })}
          </div>
          <span className="neuron-prim-more">
            {[p.pictures.length > 1 ? `a pile of ${p.pictures.length} pictures, ${p.at + 1} on top` : "a picture", p.format, size].filter(Boolean).join(" · ")}
          </span>
        </div>
      );
    }
    return (
      <div className={`neuron-prim is-${p.media}`} data-neuron-prim={p.media}>
        <span className="neuron-prim-facts">
          <i className="neuron-glyph" aria-hidden>
            {p.media === "audio" ? "◖" : "▶"}
          </i>
          {[p.voice ? `a voice note${p.voice.by ? ` by ${p.voice.by}` : ""}` : p.embed === "youtube" ? "a YouTube video" : p.media === "audio" ? "a sound" : "a video", p.voice?.ms ? clock(p.voice.ms) : undefined, p.format].filter(Boolean).join(" · ")}
        </span>
      </div>
    );
  }
  return (
    <div className="neuron-prim is-panel" data-neuron-prim="panel" data-neuron-panel={p.panel}>
      <span className="neuron-prim-facts">
        <i className="neuron-glyph" aria-hidden>
          {glyph}
        </i>
        <b>{kindWord}</b>
        {p.facts.map((f) => (
          <span key={f} className="neuron-prim-chip">
            {f}
          </span>
        ))}
      </span>
    </div>
  );
}

function Give({ g }: { g: NeuronGive }) {
  const out = g.dir === "out";
  const who = g.readers ? (out ? `→ ${g.readers}` : `← ${g.readers}`) : out ? "nothing reads it" : "nothing wired in";
  return (
    <li
      className={`neuron-give is-${g.how}${g.readers ? " is-read" : ""}`}
      style={{ "--tone": toneOf(g.type) } as React.CSSProperties}
      data-neuron-give={g.port}
      data-neuron-give-dir={g.dir}
      data-neuron-give-type={g.type}
      data-neuron-give-how={g.how}
      data-tip={g.meets ? `${out ? "To" : "From"} ${g.meets}` : undefined}
    >
      <span className="neuron-give-head">
        <i className="neuron-give-plug" aria-hidden />
        <b>{g.name}</b>
        <span className="neuron-give-who">{g.how === "formula" ? "formula only" : g.how === "map" ? (g.readers ? "bound" : "not bound") : who}</span>
      </span>
      <span className="neuron-give-shape">{g.shape}</span>
      {g.sample && <span className="neuron-give-sample">{g.sample}</span>}
    </li>
  );
}

function Side({ dir, list, none }: { dir: "in" | "out"; list: NeuronGive[]; none?: string }) {
  return (
    <section className={`neuron-io-side is-${dir}`} aria-label={dir === "in" ? "What comes into it" : "What leaves it"} data-neuron-io={dir}>
      <span className="neuron-io-cap">
        {dir === "in" ? "Takes in" : "Sends out"} <span className="neuron-field-count">{list.filter((g) => g.how !== "formula").length}</span>
      </span>
      {list.length > 0 && <ul>{list.map((g) => <Give key={`${g.dir}:${g.port}`} g={g} />)}</ul>}
      {none && (
        <p className="neuron-io-none" data-neuron-io-none={dir}>
          {none}
        </p>
      )}
    </section>
  );
}

/** the card itself, and its ins and outs, typed */
export function CentreView({ centre, glyph, kindWord, meta }: { centre: NeuronCentre; glyph: string; kindWord: string; /** words about it, under the primitive (a picture or a pile: under its preview) */ meta?: React.ReactNode }) {
  return (
    <div className="neuron-centre" data-neuron-centre={centre.primitive.kind}>
      <Primitive p={centre.primitive} glyph={glyph} kindWord={kindWord} />
      {meta}
      <div className="neuron-io">
        <Side dir="in" list={centre.takes} none={centre.takesNone} />
        <Side dir="out" list={centre.gives} none={centre.givesNone} />
      </div>
    </div>
  );
}
