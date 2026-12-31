/** A value drawn small, in the colour of its type (dataLook.ts): the same drawing on a wired card and on what a card could give. */

import { useFileSrc } from "../lib/fileSrc";
import type { DataLook } from "./dataLook";

export function Thumb({ src, width = 160 }: { src: string; width?: number }) {
  const url = useFileSrc(src || null, true, { width });
  return <span className="data-thumb">{url && <img src={url} alt="" draggable={false} decoding="async" />}</span>;
}

export function DataView({ look }: { look: DataLook }) {
  if (look.kind === "none") return null;
  if (look.kind === "rows")
    return (
      <span className="data-view is-rows" data-data-view="rows">
        <table>
          <thead>
            <tr>
              {look.columns.map((c, i) => (
                <th key={i} className={c.number ? "is-number" : undefined}>
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {look.rows.map((r, ri) => (
              <tr key={ri}>
                {r.map((c, ci) => (
                  <td key={ci} className={look.columns[ci].number ? "is-number" : undefined}>
                    {c.text || <i className="data-blank" aria-label="empty" />}
                    {c.bar !== undefined && (
                      <svg className="data-bar" width="100%" height="3" aria-hidden>
                        <rect className="data-bar-track" width="100%" height="3" rx="1.5" />
                        <rect width={`${Math.max(c.bar * 100, c.bar ? 3 : 0).toFixed(1)}%`} height="3" rx="1.5" data-bar={c.bar.toFixed(2)} />
                      </svg>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </span>
    );
  if (look.kind === "words")
    return (
      <span className="data-view is-words" data-data-view="words">
        {look.text.slice(0, 400).replace(/^#{1,6} +|\*\*|__/gm, "")}
      </span>
    );
  if (look.kind === "figure")
    return (
      <span className="data-view is-figure" data-data-view="figure">
        {look.text}
      </span>
    );
  if (look.kind === "file")
    return (
      <span className="data-view is-file" data-data-view="file">
        {look.image ? <Thumb src={look.url} width={320} /> : <b className="data-sheet">{look.ext}</b>}
        <span>{look.name}</span>
      </span>
    );
  return (
    <span className="data-view is-fields" data-data-view="fields">
      {look.fields.map(([k, v]) => (
        <span key={k}>
          <b>{k}</b>
          <span>{v}</span>
        </span>
      ))}
    </span>
  );
}

/** the place data will be, while there is none: an empty table's lines */
export const DataEmpty = ({ says }: { says: string }) => (
  <span className="data-view is-empty" data-data-view="empty">
    {says}
  </span>
);
