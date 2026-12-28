/** #/design: who can see a grid, as its ⓘ pane shows it. The live component on made-up people; presses change this page only. */

import { useState } from "react";
import { GridPeopleList } from "../shell/GridPeople";
import type { Account, GridList, ListChange } from "../shell/gridPeopleLogic";
import s from "./panel-demos.module.css";

const ACCOUNTS: Account[] = [
  { email: "ada@example.com", name: "Ada Park", color: "var(--color-pulse)", account: "admin" },
  { email: "moe@example.com", name: "Moe Lindqvist", color: "var(--color-bad)", account: "member" },
  { email: "vic@example.com", name: "Vic Adeyemi-Castellanos", color: "var(--color-ok)", account: "member" },
  { email: "uma@example.com", name: "Uma Sato", color: "var(--color-agent)", account: "viewer" },
];
const after = (l: GridList, c: ListChange): GridList =>
  "restricted" in c ? { ...l, restricted: c.restricted } : "add" in c ? { ...l, members: [...new Set([...l.members, ...c.add])] } : { ...l, members: l.members.filter((m) => !c.remove.includes(m)) };

function One({ name, start, company }: { name: string; start: GridList; company?: boolean }) {
  const [list, setList] = useState(start);
  return (
    <div data-grid-people-demo={name} className={name === "narrow" ? s.narrowPane : s.pane}>
      <div className="effect-label">{name}</div>
      <section className="pane-group">
        <div className="pane-eyebrow">Who can see it</div>
        <GridPeopleList list={list} accounts={ACCOUNTS} me="ada@example.com" everyones={company} change={async (c) => setList((l) => after(l, c))} />
      </section>
    </div>
  );
}

export function GridPeopleDemo() {
  return (
    <div className={s.marks}>
      <One name="open" start={{ restricted: false, members: [] }} />
      <One name="listed" start={{ restricted: true, members: ["ada@example.com", "moe@example.com", "vic@example.com", "newcomer@example.com"] }} />
      <One name="narrow" start={{ restricted: true, members: ["vic@example.com", "newcomer@example.com"] }} />
      <One name="company" company start={{ restricted: false, members: [] }} />
    </div>
  );
}
