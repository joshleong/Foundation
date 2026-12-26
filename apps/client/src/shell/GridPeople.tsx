/**
 * Who can see this grid, in its ⓘ pane: an admin restricts it to a list, adds and takes off people by address, or
 * opens it to everyone again. Only on a shared server, which keeps the list (docs/shared-grids.md). What is shown is
 * always the server's last answer: nothing changes here until it says so, and a list that can't be read says that.
 */

import { useEffect, useId, useRef, useState } from "react";
import { ErrorCard } from "../components/ErrorCard";
import { api } from "../lib/api";
import { PersonDot } from "./PersonDot";
import { addressesIn, couldAdd, whoSees, type Account, type GridList, type ListChange } from "./gridPeopleLogic";
import "./gridPeople.css";

type Read = { at: "reading" } | { at: "failed"; why: string } | { at: "read"; list: GridList; accounts: Account[] };

export function GridPeople({ board, me, onChanged }: { board: string; me: string; onChanged(): void }) {
  const [read, setRead] = useState<Read>({ at: "reading" });
  const path = `/api/boards/${encodeURIComponent(board)}/members`;
  const load = () => {
    setRead({ at: "reading" });
    // the company's grid is everyone's, so its people are everyone who has signed in
    Promise.all([api<GridList>(path), api<{ people: Account[] }>("/api/boards/company/people")])
      .then(([list, { people }]) => setRead({ at: "read", list, accounts: people }))
      .catch((e: Error) => setRead({ at: "failed", why: e.message }));
  };
  // the pane gives each grid its own copy of this (its key), so an answer never lands on another grid's list
  useEffect(load, []);
  const change = async (json: ListChange) => {
    const list = await api<GridList>(path, { method: "POST", json });
    setRead((r) => (r.at === "read" ? { ...r, list } : r));
    onChanged();
  };
  return (
    <section className="pane-group" data-grid-people={read.at}>
      <div className="pane-eyebrow">Who can see it</div>
      {read.at === "reading" && <div className="pane-empty">Asking the server…</div>}
      {read.at === "failed" && (
        <div className="grid-people">
          <ErrorCard message={`Couldn't read who this grid is for: ${read.why}`} fixed />
          <button type="button" className="f-pill" onClick={load}>
            Try again
          </button>
        </div>
      )}
      {read.at === "read" && <GridPeopleList {...read} me={me} everyones={board === "company"} change={change} />}
    </section>
  );
}

interface ListProps {
  list: GridList;
  accounts: Account[];
  me: string;
  /** the company's own grid, which can't be restricted */
  everyones?: boolean;
  change(what: ListChange): Promise<void>;
}

export function GridPeopleList({ list, accounts, me, everyones, change }: ListProps) {
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [off, setOff] = useState<{ email: string; name: string } | null>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const names = useId();
  // the row that held the focus is gone, so it goes to the way back
  useEffect(() => undo.current?.focus(), [off]);

  if (everyones) return <p className="grid-people-note">Everyone who can sign in to this server. The company's grid is always open.</p>;

  const send = async (what: ListChange): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setErr(null);
    try {
      await change(what);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    const { good, bad } = addressesIn(text);
    if (bad.length) return setErr(`Not an address: ${bad.join(", ")}`);
    if (!good.length) return;
    if (await send({ add: good })) {
      setText("");
      setOff(null);
      field.current?.focus();
    }
  };
  const flip = async () => {
    if (await send({ restricted: !list.restricted })) {
      setAsking(false);
      setOff(null);
    }
  };
  const people = whoSees(list, accounts, me);
  const listed = list.members.length;

  return (
    <div className="grid-people">
      <div className="grid-people-now">
        <span data-grid-open={!list.restricted}>{list.restricted ? "Only the people listed" : "Everyone on this server"}</span>
        <button type="button" className="grid-people-off" disabled={busy} aria-expanded={asking} onClick={() => (setErr(null), setAsking(!asking))}>
          {list.restricted ? "Open it…" : "Restrict it…"}
        </button>
      </div>
      {asking && (
        <div className="grid-people-ask" role="group" aria-label={list.restricted ? "Open it to everyone" : "Restrict it"}>
          <p>
            {list.restricted
              ? "Everyone who can sign in to this server will see this grid, its files and its history."
              : `Only admins${listed ? ` and the ${listed} ${listed === 1 ? "person" : "people"} on its list` : ""} will see it. It closes at once for everyone else${listed ? "" : ", until you add them"}.`}
          </p>
          <button type="button" className="f-pill is-primary" disabled={busy} onClick={() => void flip()}>
            {list.restricted ? "Open to everyone" : "Restrict it"}
          </button>
          <button type="button" className="f-pill" disabled={busy} onClick={() => setAsking(false)}>
            Cancel
          </button>
        </div>
      )}
      {list.restricted && (
        <>
          <ul className="grid-people-rows">
            {people.map((p) => (
              <li key={p.email} className="pane-row is-person" data-tip={p.email} data-listed={p.email}>
                <PersonDot name={p.name} color={p.color} />
                {p.standing === "new" ? (
                  // the address is all there is to know them by, so it is never cut short
                  <span className="pane-label grid-people-new">
                    {p.email}
                    <small>Not signed in yet</small>
                  </span>
                ) : (
                  <span className="pane-label">{p.name}</span>
                )}
                {p.standing === "admin" ? (
                  <span className="person-role">{p.you ? "You · admin" : "Admin"}</span>
                ) : (
                  <button type="button" className="grid-people-off" disabled={busy} aria-label={`Take ${p.name} off`} onClick={() => void send({ remove: [p.email] }).then((ok) => ok && setOff({ email: p.email, name: p.name }))}>
                    Take off
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div role="status">
            {off && (
              <div className="grid-people-undo">
                <span>{off.name} can't see it now.</span>
                <button ref={undo} type="button" className="grid-people-off" disabled={busy} onClick={() => void send({ add: [off.email] }).then((ok) => ok && (setOff(null), field.current?.focus()))}>
                  Undo
                </button>
              </div>
            )}
          </div>
          <form
            className="grid-people-add"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <input ref={field} value={text} list={names} placeholder="name@company.com" aria-label="Add people by address" autoComplete="off" spellCheck={false} onChange={(e) => (setText(e.target.value), setErr(null))} onKeyDown={(e) => e.stopPropagation()} />
            <datalist id={names}>
              {couldAdd(list, accounts).map((a) => (
                <option key={a.email} value={a.email}>
                  {a.name}
                </option>
              ))}
            </datalist>
            <button type="submit" className="f-pill" disabled={busy || !text.trim()}>
              Add
            </button>
          </form>
          <p className="grid-people-note">Admins see every grid. Being listed doesn't let someone sign in to the server.</p>
        </>
      )}
      {err && <ErrorCard message={err} onDismiss={() => setErr(null)} />}
    </div>
  );
}
