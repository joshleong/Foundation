/**
 * Where the servers are, drawn (DESIGN §5 "Server switch"): the list is the map. A line leaves this computer and
 * passes your network, Tailscale and the internet, and each server hangs off it at its own stop, so how far away it
 * is, is where it sits. The part of the line in use is lit. `ServerRoute` is the same line laid flat, for one server.
 */
import type { ReactNode } from "react";
import { CloudGlyph, ComputerGlyph, GlobeGlyph, LockGlyph, RackGlyph, TeamGlyph, WifiGlyph } from "../shell/glyphs";
import type { ServerKind } from "./model";
import { PLACE_LABEL, rowLine, stateTone, type ServerPlace, type ServerRow, type ServerState } from "./servers";

export function ServerGlyph({ kind, size = 16 }: { kind: ServerKind; size?: number }) {
  if (kind === "cloud") return <CloudGlyph size={size} />;
  if (kind === "team") return <TeamGlyph size={size} />;
  if (kind === "rack") return <RackGlyph size={size} />;
  return <ComputerGlyph size={size} />;
}
function PlaceGlyph({ place, size = 14 }: { place: ServerPlace; size?: number }) {
  if (place === "network") return <WifiGlyph size={size} />;
  if (place === "tailnet") return <LockGlyph size={size} />;
  return <GlobeGlyph size={size} />;
}

export function StateDot({ state }: { state: ServerState }) {
  return <i className="server-switch-dot" data-tone={stateTone(state)} aria-hidden />;
}

/** a piece of the line beside one row: down to it, across to it, on past it */
function Rail({ lit, last, arm, broken }: { lit?: "here" | "past"; last: boolean; arm: boolean; broken?: boolean }) {
  return (
    <span className="server-rail" aria-hidden>
      <i className="server-rail-up" data-lit={lit ? "" : undefined} />
      {!last && <i className="server-rail-down" data-lit={lit === "past" ? "" : undefined} />}
      {arm && <i className="server-rail-arm" data-lit={lit === "here" ? "" : undefined} data-broken={broken || undefined} />}
    </span>
  );
}

export function ServerMap({ rows, action, onOpen }: { rows: ServerRow[]; action: (r: ServerRow) => ReactNode; onOpen?: (id: string) => void }) {
  const [here, ...rest] = rows;
  if (!here) return null;
  // the line's stops in order: each place's name, then its servers
  const stops = rest.flatMap((r, i) => [...(i === 0 || rest[i - 1].place !== r.place ? [{ place: r.place }] : []), { row: r }]) as Array<{ place?: ServerPlace; row?: ServerRow }>;
  const used = stops.findIndex((s) => s.row?.inUse);
  return (
    <ul className="server-map">
      <ServerItem row={here} action={action(here)} onOpen={onOpen} />
      {stops.map((s, i) => {
        const lit = used < 0 || i > used ? undefined : i === used ? "here" : "past";
        const last = i === stops.length - 1;
        return s.row ? (
          <ServerItem key={s.row.id} row={s.row} action={action(s.row)} onOpen={onOpen} rail={<Rail lit={lit} last={last} arm broken={s.row.state === "down"} />} />
        ) : (
          <li key={s.place} className="server-stop">
            <Rail lit={lit} last={false} arm={false} />
            <span className="server-stop-glyph">
              <PlaceGlyph place={s.place!} />
            </span>
            {PLACE_LABEL[s.place!]}
          </li>
        );
      })}
    </ul>
  );
}

function ServerItem({ row, rail, action, onOpen }: { row: ServerRow; rail?: ReactNode; action: ReactNode; onOpen?: (id: string) => void }) {
  return (
    <li className="server-item" data-server={row.id} data-state={row.state} data-current={row.inUse || undefined}>
      {rail}
      <button type="button" className="server-item-open" onClick={() => onOpen?.(row.id)} aria-label={`${row.name}: ${rowLine(row)}${row.inUse ? ", in use" : ""}. More about it`}>
        <span className="server-item-glyph">
          <ServerGlyph kind={row.kind} size={20} />
        </span>
        <span className="server-item-words">
          <b>{row.name}</b>
          <span>
            {row.state !== "you" && <StateDot state={row.state} />}
            {rowLine(row)}
          </span>
        </span>
      </button>
      {action}
    </li>
  );
}

/** one server, and the way to it: this computer, what lies between, the server */
export function ServerRoute({ row }: { row: ServerRow }) {
  const going = row.state === "checking" || row.state === "starting";
  const cut = row.state === "down" || row.state === "failed" || row.state === "stopped" || row.state === "you";
  const lit = row.inUse && !cut && !going ? "" : undefined;
  const link = going ? "going" : cut ? "cut" : "whole";
  if (row.place === "here")
    return (
      <div className="server-route is-here" role="img" aria-label={`The server is on this computer: ${rowLine(row)}`}>
        <span className="server-route-end" data-lit={lit}>
          <svg width="96" height="68" viewBox="0 0 96 68" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="8" y="3" width="80" height="50" rx="5" />
            <path d="M34 65h28M48 53v12" />
            <g className="server-route-inner" data-link={link}>
              <rect x="33" y="16" width="30" height="10" rx="2.5" />
              <rect x="33" y="30" width="30" height="10" rx="2.5" />
              <path d="M38 21h.1M38 35h.1M50 21h7M50 35h7" />
            </g>
          </svg>
        </span>
      </div>
    );
  return (
    <div className="server-route" role="img" aria-label={`From this computer, by ${PLACE_LABEL[row.place]}, to ${row.name}: ${rowLine(row)}`}>
      <span className="server-route-end">
        <ComputerGlyph size={32} />
        <span>{PLACE_LABEL.here}</span>
      </span>
      <span className="server-route-way" data-link={link} data-lit={lit}>
        <span className="server-route-line">
          <i />
          <PlaceGlyph place={row.place} size={16} />
          <i />
        </span>
        <span>{PLACE_LABEL[row.place]}</span>
      </span>
      <span className="server-route-end" data-lit={lit} data-off={cut || undefined}>
        <ServerGlyph kind={row.kind} size={32} />
        <span>{row.name}</span>
      </span>
    </div>
  );
}
