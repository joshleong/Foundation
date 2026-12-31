/**
 * A look at what travels along a wire (2026-11-24, Josh: "we should do more to give a sample of the data that is
 * coming out of another card"). One way to say a value, used wherever a wire or a port is read:
 *
 *   - `peek(value)`        a few words: "12 rows × 4 columns", "text · 340 characters", "a picture: render.png"
 *   - `<ValueSample/>`     the value itself, small: rows as a little table (4 × 4), a picture as a thumbnail,
 *                          an object as its first fields, text as its first lines
 *
 * Pure and cheap: nothing here subscribes to anything, the caller passes the value it already has.
 */

import "./flow.css";
import { shapeOf, type Shape } from "./flowShape";

export { shapeOf, type Shape };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** a value in a few words */
export function peek(v: unknown): string {
  const s = shapeOf(v);
  switch (s.kind) {
    case "none":
      return "nothing on it yet";
    case "text": {
      const lines = s.text.split("\n").length;
      return lines > 1 ? `text · ${plural(lines, "line")}` : `text · ${plural(s.text.length, "character")}`;
    }
    case "number":
      return s.text;
    case "rows":
      return `${plural(s.total, "row")} × ${plural(s.cols, "column")}`;
    case "file":
      return `${s.image ? "a picture" : "a file"}: ${s.name}`;
    case "fields":
      return `${plural(s.total, "field")}: ${s.fields.map(([k]) => k).slice(0, 3).join(", ")}${s.total > 3 ? "…" : ""}`;
    case "list":
      return plural(s.total, "item");
  }
}

/** the value, small enough to sit on a wire or in a port's card */
export function ValueSample({ value, compact = false }: { value: unknown; compact?: boolean }) {
  const s = shapeOf(value);
  if (s.kind === "none") return <span className="flow-sample is-none">nothing on it yet</span>;
  if (s.kind === "text" || s.kind === "number") {
    const max = compact ? 90 : 280;
    const t = s.text.length > max ? `${s.text.slice(0, max - 1)}…` : s.text;
    return <span className={`flow-sample is-text${compact ? " is-compact" : ""}`}>{t}</span>;
  }
  if (s.kind === "file") {
    return (
      <span className="flow-sample is-file">
        {s.image && <img src={s.url} alt="" loading="lazy" draggable={false} />}
        <span>{s.name}</span>
      </span>
    );
  }
  if (s.kind === "rows") {
    const rows = compact ? s.rows.slice(0, 3) : s.rows;
    return (
      <span className="flow-sample is-rows">
        <table>
          {s.head && (
            <thead>
              <tr>
                {s.head.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {(s.total > rows.length || s.cols > 4) && (
          <span className="flow-sample-more">
            {s.total > rows.length ? `+${plural(s.total - rows.length, "row")}` : ""}
            {s.total > rows.length && s.cols > 4 ? " · " : ""}
            {s.cols > 4 ? `+${plural(s.cols - 4, "column")}` : ""}
          </span>
        )}
      </span>
    );
  }
  const n = compact ? 3 : 5;
  if (s.kind === "fields") {
    return (
      <span className="flow-sample is-fields">
        {s.fields.slice(0, n).map(([k, v]) => (
          <span key={k}>
            <b>{k}</b> {v}
          </span>
        ))}
        {s.total > n && <span className="flow-sample-more">+{plural(s.total - n, "field")}</span>}
      </span>
    );
  }
  return (
    <span className="flow-sample is-fields">
      {s.items.slice(0, n).map((x, i) => (
        <span key={i}>{x}</span>
      ))}
      {s.total > s.items.length && <span className="flow-sample-more">+{plural(s.total - s.items.length, "item")}</span>}
    </span>
  );
}
