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

import { useTableSource } from "../components/TableFeed";
import { useState } from "react";
import { isTicked, parsePlaceRaw, type ColumnType } from "@foundation/protocol";
import { useFileSrc } from "../lib/fileSrc";
import { Holds } from "./CardFace";
import type { NeuronCentre, NeuronGive, NeuronPrimitive } from "./centre";

const NOTE_LINES = 14;
const TABLE_COLS = 6;
const TABLE_ROWS = 8;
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

function Primitive({ p, glyph, kindWord, onSize }: { p: NeuronPrimitive; glyph: string; kindWord: string; onSize: (size: string) => void }) {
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
            {p.body.slice(0, TABLE_ROWS).map((r, ri) => (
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
        {p.rows > TABLE_ROWS && <span className="neuron-prim-more">and {p.rows - TABLE_ROWS} more rows</span>}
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
                  <Thumb src={p.pictures[i].src} name={p.pictures[i].name} onSize={depth === 0 ? (w, h) => onSize(`${w} × ${h}`) : undefined} />
                </span>
              );
            })}
          </div>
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
      {/* what it holds now, as itself: a system's rows, an app's values */}
      {p.holds.length > 0 && <Holds holds={p.holds} />}
    </div>
  );
}

/** one way in or out, as a line of the ledger: its name and type, who reads it, its shape and what is on it now. No
 *  colour: the type is a word (2026-12-10, Josh: "don't use the color accents") */
function Give({ g }: { g: NeuronGive }) {
  const out = g.dir === "out";
  const who = g.readers ? (out ? `to ${g.readers}` : `from ${g.readers}`) : out ? "nothing reads it" : "nothing wired in";
  return (
    <li
      className={`neuron-give is-${g.how}${g.readers ? " is-read" : ""}`}
      data-neuron-give={g.port}
      data-neuron-give-dir={g.dir}
      data-neuron-give-type={g.type}
      data-neuron-give-how={g.how}
      data-tip={g.meets ? `${out ? "To" : "From"} ${g.meets}` : undefined}
    >
      <span className="neuron-give-head">
        <b>{g.name}</b>
        <span className="neuron-give-type">{g.type}</span>
      </span>
      <span className="neuron-give-shape">
        {g.shape}
        {g.how !== "formula" && <span className="neuron-give-who"> · {g.how === "map" ? (g.readers ? "bound" : "not bound") : who}</span>}
      </span>
      {g.sample && <span className="neuron-give-sample">{g.sample}</span>}
    </li>
  );
}

function Side({ dir, list: all, none }: { dir: "in" | "out"; list: NeuronGive[]; none?: string }) {
  // a side with its own sentence (nothing by a wire) says the formula-only lines in it already
  const list = none ? all.filter((g) => g.how !== "formula") : all;
  return (
    <section className={`neuron-io-side is-${dir}`} aria-label={dir === "in" ? "What comes into it" : "What leaves it"} data-neuron-io={dir}>
      <span className="neuron-io-cap">
        {dir === "in" ? "Takes in" : "Sends out"} <span className="neuron-io-count">{list.filter((g) => g.how !== "formula").length}</span>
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

/** longer than this, a fact is words, not a figure: it takes its own row in the ledger */
const FIGURE = 14;

/** a picture's or a pile's facts, as figures with their names under them */
function factsOf(p: NeuronPrimitive, size: string | null): Array<[string, string]> {
  if (p.kind !== "media" || p.media !== "image") return [];
  const n = p.pictures.length;
  return [
    ...(n > 1 ? ([["Pictures", String(n)], ["On top", `${p.at + 1} of ${n}`]] as Array<[string, string]>) : []),
    ...(size ? ([["Size", size]] as Array<[string, string]>) : []),
    ...(p.format ? ([["Format", p.format]] as Array<[string, string]>) : []),
  ];
}

/**
 * The card itself, then its ledger: its facts as figures, and what it takes in and sends out
 * in two columns (2026-12-10, Josh: "the meta data text can be better organized at the bottom … better fonts and
 * padding and spacing"). One reading order, left to right and top to bottom, hairlines between the parts.
 */
export function CentreView({ centre, glyph, kindWord, cardId }: { centre: NeuronCentre; glyph: string; kindWord: string; cardId?: string }) {
  const [size, setSize] = useState<string | null>(null);
  // a table says where its rows come from, live or copied, as the table's own strip does (TableFeed.tsx)
  const source = useTableSource(centre.primitive.kind === "table" ? cardId : undefined);
  const facts = [...factsOf(centre.primitive, size), ...source];
  return (
    <div className="neuron-centre" data-neuron-centre={centre.primitive.kind}>
      <Primitive p={centre.primitive} glyph={glyph} kindWord={kindWord} onSize={setSize} />
      <div className="neuron-ledger" data-neuron-ledger>
        {facts.length > 0 && (
          <dl className="neuron-facts" data-neuron-facts>
            {facts.map(([k, v]) => (
              // a figure (5, 1 of 5, 1400 × 788) sits in a cell; words (where a table's rows come from) take the row
              <div key={k} className={v.length > FIGURE ? "is-words" : undefined}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="neuron-io">
          <Side dir="in" list={centre.takes} none={centre.takesNone} />
          <Side dir="out" list={centre.gives} none={centre.givesNone} />
        </div>
      </div>
    </div>
  );
}
