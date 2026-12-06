/**
 * The Today panel's tabs (2026-12-03, Josh): the first is the dashboard, a few rows of each part and a press into it;
 * the others are the parts themselves, with what they need to be changed.
 *  - Inbox (Notifications): what was said to you in ChatForm and on the grids.
 *  - Company: the company's goals. A super admin sets them, and keeps the list of super admins.
 *  - Goals & todos (one tab since 2026-12-05, Josh: "Goals and Todos should be the same sub-panel"): what wants you
 *    (asks, stages, files), your own todos and the ones a super admin gave you (a super admin assigns them to anyone
 *    here); then the person's own goals, each of which may be linked to a note on a grid, set here.
 *  - Apps: the company's vibe-coded apps, one press away.
 * Every tab wears its mark; in a narrow panel the tabs you're not in are their marks alone (named on hover).
 * An empty part says so in a few words. Presentational over `TodayPanelData`; what it does goes through `actions`,
 * so `#/design` draws it from fixtures.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { Assigned, CompanyApp, CompanyGoal, FocusItem, Goal, NoteLink, Person, SuperAdmin, TodayState } from "./model";
import type { HyperFormState } from "./hyperformLogic";
import type { TodayNotice } from "./noticesLogic";
import { AppRow, FocusRow, GoalRow, HyperFormLine } from "./Today";
import { NoticeItem, NoticeList } from "./TodayNotices";
import { goToPlace, plainPress } from "../lib/goPlace";
import { placeHref } from "./noticesLogic";

export type TodayTab = "today" | "notices" | "company" | "todos" | "apps";

const G = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
/** the panel's marks, one per part: on its tab, and on its card on the dashboard */
const GLYPH = {
  /** Overview: the dashboard, a tall part and two short ones */
  today: (
    <svg {...G}>
      <rect x="2.5" y="2.5" width="4.6" height="11" rx="1.2" />
      <rect x="9" y="2.5" width="4.5" height="4.4" rx="1.2" />
      <rect x="9" y="9.1" width="4.5" height="4.4" rx="1.2" />
    </svg>
  ),
  /** Inbox: a tray, with what came in resting in it */
  notices: (
    <svg {...G}>
      <path d="M2.5 9.2 4.3 3.6a1 1 0 0 1 1-.7h5.4a1 1 0 0 1 1 .7l1.8 5.6v2.9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1Z" />
      <path d="M2.6 9.3h3.1l.8 1.5h3l.8-1.5h3.1" />
    </svg>
  ),
  /** Company: a flag on its pole, what everyone is headed for */
  company: (
    <svg {...G}>
      <path d="M3.5 14V2.5" />
      <path d="M3.5 3h8.2l-1.9 2.7 1.9 2.7H3.5" />
    </svg>
  ),
  /** Goals & todos: a target, and the tick of one done */
  todos: (
    <svg {...G}>
      <circle cx="7.4" cy="8.6" r="5" />
      <circle cx="7.4" cy="8.6" r="1.9" />
      <path d="m9.4 6.6 4-4M11.6 2.4h1.9v1.9" />
    </svg>
  ),
  /** My goals, on the dashboard: a person */
  goals: (
    <svg {...G}>
      <circle cx="8" cy="5.3" r="2.6" />
      <path d="M3 13.5c.5-2.6 2.5-4 5-4s4.5 1.4 5 4" />
    </svg>
  ),
  /** Apps: four tiles, one of them round */
  apps: (
    <svg {...G}>
      <rect x="2.5" y="2.5" width="4.4" height="4.4" rx="1.2" />
      <circle cx="11.3" cy="4.7" r="2.2" />
      <rect x="2.5" y="9.1" width="4.4" height="4.4" rx="1.2" />
      <rect x="9.1" y="9.1" width="4.4" height="4.4" rx="1.2" />
    </svg>
  ),
} as const;

// in the order they stand: the dashboard, what came in, then the parts you set
const TABS: Array<{ id: TodayTab; label: string; name?: string }> = [
  { id: "today", label: "Overview" },
  { id: "notices", label: "Inbox", name: "Notifications" },
  { id: "company", label: "Company", name: "Company goals" },
  { id: "todos", label: "Goals & todos", name: "My goals and todos" },
  { id: "apps", label: "Apps" },
];
const TAB_KEY = "foundation.today.tab";
function savedTab(): TodayTab {
  try {
    const kept = localStorage.getItem(TAB_KEY);
    // My goals was a tab of its own until 2026-12-05: it is in Goals & todos now
    const t = (kept === "goals" ? "todos" : kept) as TodayTab | null;
    return t && TABS.some((x) => x.id === t) ? t : "today";
  } catch {
    return "today";
  }
}

export interface TodayActions {
  saveGoal(g: Partial<Goal> & { id?: string }): Promise<void>;
  saveCompanyGoal(g: Partial<CompanyGoal> & { id?: string }): Promise<void>;
  findNotes(q: string): Promise<NoteLink[]>;
  loadSuperAdmins(): Promise<SuperAdmin[]>;
  setSuperAdmin(email: string, remove?: boolean): Promise<SuperAdmin[]>;
  loadAssign(): Promise<{ people: Person[]; assigned: Assigned[] }>;
  assignTodo(to: string, title: string, dueAt: number | null): Promise<Assigned[]>;
}

export interface TodayPanelData {
  today: TodayState | null;
  /** what wants you that isn't a notification (asks, stages, files, changes) */
  wants: FocusItem[];
  notices: { rows: TodayNotice[]; unseen: number; busy?: boolean; now?: number; onOpen?(n: TodayNotice): void; onAll?(): void; onSeeAll?(): void };
  appStatus: Record<string, "ok" | "warn">;
  pointed: Set<string>;
  hyperform?: HyperFormState;
}

const dateInput = (v: string) => (v ? Date.parse(`${v}T12:00:00`) : null);

export function TodayPanel({ data, actions, initialTab }: { data: TodayPanelData; actions: TodayActions; initialTab?: TodayTab }) {
  const [tab, setTabState] = useState<TodayTab>(() => initialTab ?? savedTab());
  const setTab = (t: TodayTab) => {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* private window */
    }
  };
  const t = data.today;
  const company = t?.company ?? { goals: [], canSet: false };
  const todos = t?.todos ?? [];
  const goals = t?.goals ?? [];
  const apps = (t?.apps ?? []).filter((a) => a.id !== "foundation");
  // only what is new carries a count on its tab (the rest show theirs inside)
  const counts: Partial<Record<TodayTab, number>> = { notices: data.notices.unseen };

  return (
    <div className="today-panel" data-today-tab={tab}>
      <div className="today-tabs" role="tablist" aria-label="Today">
        {TABS.map((x) => (
          <button key={x.id} type="button" role="tab" id={`today-tab-${x.id}`} aria-selected={tab === x.id} aria-controls="today-tabpanel" className="today-tab" onClick={() => setTab(x.id)} data-today-tab-btn={x.id} aria-label={counts[x.id] ? `${x.name ?? x.label}, ${counts[x.id]} new` : (x.name ?? x.label)} data-tip={x.name ?? x.label}>
            {GLYPH[x.id]}
            <span className="today-tab-name">{x.label}</span>
            {!!counts[x.id] && <span className="today-tab-n">{counts[x.id]}</span>}
          </button>
        ))}
      </div>
      <div className="today-tabpanel" id="today-tabpanel" role="tabpanel" aria-labelledby={`today-tab-${tab}`} key={tab}>
        {tab === "today" && <Overview data={data} actions={actions} go={setTab} apps={apps} />}
        {tab === "company" && <CompanyTab goals={company.goals} canSet={company.canSet} superAdmin={!!t?.superAdmin} pointed={data.pointed} actions={actions} />}
        {tab === "todos" && (
          <>
            <h3 className="today-part">
              {GLYPH.todos}
              <span className="f-eyebrow">Todos</span>
            </h3>
            <TodosTab wants={data.wants} todos={todos} superAdmin={!!t?.superAdmin} pointed={data.pointed} actions={actions} loaded={!!t} />
            <h3 className="today-part">
              {GLYPH.goals}
              <span className="f-eyebrow">My goals</span>
            </h3>
            <GoalsTab today={t} goals={goals} pointed={data.pointed} actions={actions} />
          </>
        )}
        {tab === "notices" && <NoticeList {...data.notices} pointed={data.pointed} />}
        {tab === "apps" && (
          <section className="today-group" aria-label="Apps">
            {apps.length === 0 && <p className="today-empty">{t ? "No apps yet." : "…"}</p>}
            {apps.map((a) => (
              <AppRow key={a.id} app={a} status={a.connector ? (data.appStatus[a.connector] ?? "unknown") : undefined} pointed={data.pointed.has(a.id)} />
            ))}
            {data.hyperform && <HyperFormLine state={data.hyperform} />}
          </section>
        )}
      </div>
    </div>
  );
}

// ---------- the dashboard ----------

/** one part on the dashboard: its name and count as the press into its tab, a few rows, or a short empty line */
function Card({ title, part, count, to, go, empty, children }: { title: string; part: keyof typeof GLYPH; count?: number; to: TodayTab; go(t: TodayTab): void; empty?: string | false; children?: React.ReactNode }) {
  return (
    <section className="today-card" aria-label={title} data-today-card={part}>
      <button type="button" className="today-card-head" onClick={() => go(to)} aria-label={`${title}: see all`}>
        <span className="today-card-glyph">{GLYPH[part]}</span>
        <span className="f-eyebrow">{title}</span>
        {!!count && <span className="today-count">{count}</span>}
        <span className="today-card-more" aria-hidden>
          ›
        </span>
      </button>
      {empty ? <p className="today-empty is-short">{empty}</p> : children}
    </section>
  );
}

function Overview({ data, actions, go, apps }: { data: TodayPanelData; actions: TodayActions; go(t: TodayTab): void; apps: CompanyApp[] }) {
  const t = data.today;
  const loading = !t;
  const company = (t?.company.goals ?? []).filter((g) => g.status === "active");
  const todos = (t?.todos ?? []).filter((g) => g.status === "active");
  const goals = (t?.goals ?? []).filter((g) => g.status === "active");
  const wants = data.wants;
  return (
    <div className="today-overview">
      <Card title="Company goals" part="company" count={company.length} to="company" go={go} empty={!loading && company.length === 0 && "None set yet"}>
        {company.slice(0, 3).map((g) => (
          <GoalRow key={g.id} goal={g} compact pointed={data.pointed.has(g.id)} />
        ))}
      </Card>
      <Card title="Todos" part="todos" count={todos.length + wants.length} to="todos" go={go} empty={!loading && todos.length + wants.length === 0 && "Nothing to do"}>
        {wants.slice(0, 2).map((f) => (
          <FocusRow key={f.id} item={f} pointed={data.pointed.has(f.id)} />
        ))}
        {todos.slice(0, Math.max(0, 3 - Math.min(2, wants.length))).map((g) => (
          <GoalRow key={g.id} goal={g} compact pointed={data.pointed.has(g.id)} onDone={g.source === "foundation" ? () => void actions.saveGoal({ id: g.id, status: "done", progress: 1 }) : undefined} />
        ))}
      </Card>
      <Card title="My goals" part="goals" count={goals.length} to="todos" go={go} empty={!loading && goals.length === 0 && "No goals yet"}>
        {goals.slice(0, 3).map((g) => (
          <GoalRow key={g.id} goal={g} compact pointed={data.pointed.has(g.id)} />
        ))}
      </Card>
      <Card title="Notifications" part="notices" count={data.notices.unseen} to="notices" go={go} empty={!loading && data.notices.rows.length === 0 && (data.notices.busy ? "Looking…" : "Nothing new")}>
        {data.notices.rows.slice(0, 3).map((n) => (
          <NoticeItem key={n.id} n={n} now={data.notices.now} onOpen={data.notices.onOpen} pointed={data.pointed.has(n.id)} />
        ))}
      </Card>
      <Card title="Apps" part="apps" to="apps" go={go} empty={!loading && apps.length === 0 && "No apps yet"}>
        <div className="today-app-tiles">
          {apps.slice(0, 8).map((a) => (
            <AppTile key={a.id} app={a} status={a.connector ? data.appStatus[a.connector] : undefined} pointed={data.pointed.has(a.id)} />
          ))}
        </div>
      </Card>
    </div>
  );
}

/** an app on the dashboard: its mark with its status on it, its name beside it */
function AppTile({ app, status, pointed }: { app: CompanyApp; status?: "ok" | "warn"; pointed?: boolean }) {
  const tone = status ?? (app.deploy ? (app.deploy.lastDeploy === "failed" ? "bad" : app.deploy.lastDeploy === "building" ? "warn" : "ok") : undefined);
  const body = (
    <>
      <span className="today-glyph" aria-hidden>
        {app.glyph}
        {app.url && tone && <i className="today-dot" data-tone={tone} />}
      </span>
      <span className="today-app-tile-name">{app.name}</span>
    </>
  );
  return app.url ? (
    <a className="today-app-tile" href={app.url} target="_blank" rel="noreferrer" data-tip={app.role} data-pointed={pointed || undefined}>
      {body}
    </a>
  ) : (
    <span className="today-app-tile" data-unlinked data-tip={`${app.role} · not linked yet`} tabIndex={0}>
      {body}
    </span>
  );
}

// ---------- Company ----------

function CompanyTab({ goals, canSet, superAdmin, pointed, actions }: { goals: CompanyGoal[]; canSet: boolean; superAdmin: boolean; pointed: Set<string>; actions: TodayActions }) {
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  const add = () => {
    if (!title.trim()) return;
    void actions.saveCompanyGoal({ title: title.trim(), owner: owner.trim(), dueAt: dateInput(due) });
    setTitle("");
    setOwner("");
    setDue("");
  };
  return (
    <>
      <section className="today-group" aria-label="Company goals">
        {goals.length === 0 && <p className="today-empty is-short">{canSet ? "None set yet. Add the first below." : "None set yet."}</p>}
        {goals.map((g) => (
          <GoalRow key={g.id} goal={g} pointed={pointed.has(g.id)} onDone={canSet ? () => void actions.saveCompanyGoal({ id: g.id, status: "done", progress: 1 }) : undefined} />
        ))}
        {canSet && (
          <form
            className="today-form"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input className="today-field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Set a company goal…" aria-label="A company goal" />
            {title.trim() && (
              <div className="today-form-row">
                <input className="today-field" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Who carries it (everyone)" aria-label="Who carries it" />
                <input className="today-field is-date" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due" />
                <button type="submit" className="today-btn is-primary">
                  Set
                </button>
              </div>
            )}
          </form>
        )}
      </section>
      {superAdmin && <SuperAdmins actions={actions} />}
    </>
  );
}

function SuperAdmins({ actions }: { actions: TodayActions }) {
  const [list, setList] = useState<SuperAdmin[] | null>(null);
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void actions.loadSuperAdmins().then(setList, (e: Error) => setErr(e.message));
  }, [actions]);
  const change = (e: string, remove: boolean) => {
    setErr(null);
    void actions.setSuperAdmin(e, remove).then(setList, (x: Error) => setErr(x.message));
  };
  return (
    <section className="today-group" aria-label="Super admins" data-today-super-admins>
      <h3 className="f-eyebrow">Super admins</h3>
      <p className="today-empty is-short">They set the company's goals and assign todos.</p>
      <ul className="today-people">
        {(list ?? []).map((s) => (
          <li key={s.email}>
            <span>{s.email}</span>
            {s.fixed ? (
              <span className="today-tag" data-tip="Set in the server's settings (FOUNDATION_SUPER_ADMIN_EMAILS)">
                Server
              </span>
            ) : (
              <button type="button" className="today-btn is-quiet" onClick={() => change(s.email, true)} aria-label={`Take ${s.email} off the super admins`}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="today-form-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!email.trim()) return;
          change(email.trim(), false);
          setEmail("");
        }}
      >
        <input className="today-field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Add a super admin by email…" aria-label="Add a super admin by email" />
        <button type="submit" className="today-btn is-primary" disabled={!email.trim()}>
          Add
        </button>
      </form>
      {err && <p className="today-error">{err}</p>}
    </section>
  );
}

// ---------- Todos ----------

function TodosTab({ wants, todos, superAdmin, pointed, actions, loaded }: { wants: FocusItem[]; todos: Goal[]; superAdmin: boolean; pointed: Set<string>; actions: TodayActions; loaded: boolean }) {
  const [draft, setDraft] = useState("");
  return (
    <>
      <section className="today-group" aria-label="Todos">
        {loaded && wants.length === 0 && todos.length === 0 && <p className="today-empty is-short">Nothing to do.</p>}
        {wants.map((f) => (
          <FocusRow key={f.id} item={f} pointed={pointed.has(f.id)} />
        ))}
        {todos.map((g) => (
          <GoalRow key={g.id} goal={g} pointed={pointed.has(g.id)} onDone={g.source === "foundation" ? () => void actions.saveGoal({ id: g.id, status: "done", progress: 1 }) : undefined} />
        ))}
        <form
          className="today-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            void actions.saveGoal({ title: draft.trim(), kind: "todo" });
            setDraft("");
          }}
        >
          <input className="today-field" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a todo…" aria-label="Add a todo" />
        </form>
      </section>
      {superAdmin && <AssignTodos actions={actions} />}
    </>
  );
}

function AssignTodos({ actions }: { actions: TodayActions }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [assigned, setAssigned] = useState<Assigned[]>([]);
  const [to, setTo] = useState("");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void actions.loadAssign().then(
      (r) => {
        setPeople(r.people);
        setAssigned(r.assigned);
      },
      (e: Error) => setErr(e.message),
    );
  }, [actions]);
  return (
    <section className="today-group" aria-label="Assign a todo" data-today-assign>
      <h3 className="f-eyebrow">Assign</h3>
      <form
        className="today-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!to || !title.trim()) return;
          setErr(null);
          void actions.assignTodo(to, title.trim(), dateInput(due)).then(setAssigned, (x: Error) => setErr(x.message));
          setTitle("");
          setDue("");
        }}
      >
        <input className="today-field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A todo for someone…" aria-label="The todo" />
        <div className="today-form-row">
          <select className="today-field" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Who it's for">
            <option value="">Who…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input className="today-field is-date" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due" />
          <button type="submit" className="today-btn is-primary" disabled={!to || !title.trim()}>
            Assign
          </button>
        </div>
      </form>
      {err && <p className="today-error">{err}</p>}
      {assigned.map((g) => (
        <div key={g.id} className="today-assigned" data-done={g.status === "done" || undefined}>
          <span className="today-assigned-title">{g.title}</span>
          <span className="today-tag">{g.status === "done" ? "Done · " : ""}{g.to}</span>
        </div>
      ))}
    </section>
  );
}

// ---------- My goals: the person's own page ----------

function GoalsTab({ today, goals, pointed, actions }: { today: TodayState | null; goals: Goal[]; pointed: Set<string>; actions: TodayActions }) {
  const [draft, setDraft] = useState("");
  const [linking, setLinking] = useState<string | null>(null);
  const who = today?.profile ? [today.profile.title, today.profile.team].filter(Boolean).join(" · ") : "";
  return (
    <section className="today-group today-mine" aria-label="My goals">
      {today && (
        <div className="today-mine-head">
          <span className="today-mine-name">{today.person.name}</span>
          {who && <span className="today-mine-role">{who}</span>}
        </div>
      )}
      {today && goals.length === 0 && <p className="today-empty is-short">No goals yet.</p>}
      {goals.map((g) => (
        <div key={g.id} className="today-goal-wrap">
          <GoalRow goal={g} pointed={pointed.has(g.id)} onDone={g.source === "foundation" ? () => void actions.saveGoal({ id: g.id, status: "done", progress: 1 }) : undefined} />
          <div className="today-goal-link">
            {g.link && g.board && g.objectId ? (
              <>
                <a
                  className="today-note-link"
                  href={placeHref(g.board, g.objectId)}
                  onClick={(e) => {
                    if (!plainPress(e)) return;
                    e.preventDefault();
                    goToPlace(g.board!, g.objectId!);
                  }}
                >
                  <span aria-hidden>▤</span> {g.link.title} <span className="today-note-where">· {g.link.boardName}</span>
                </a>
                <button type="button" className="today-btn is-quiet" onClick={() => void actions.saveGoal({ id: g.id, board: null, objectId: null })} aria-label={`Unlink the note from “${g.title}”`}>
                  Unlink
                </button>
              </>
            ) : g.source === "foundation" && g.status === "active" ? (
              <button type="button" className="today-btn is-quiet" onClick={() => setLinking(linking === g.id ? null : g.id)} aria-expanded={linking === g.id}>
                Link a note
              </button>
            ) : null}
          </div>
          {linking === g.id && (
            <NotePicker
              find={actions.findNotes}
              onPick={(n) => {
                setLinking(null);
                void actions.saveGoal({ id: g.id, board: n.board, objectId: n.objectId });
              }}
              onClose={() => setLinking(null)}
            />
          )}
        </div>
      ))}
      <form
        className="today-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          void actions.saveGoal({ title: draft.trim(), kind: "goal" });
          setDraft("");
        }}
      >
        <input className="today-field" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a goal…" aria-label="Add a goal" />
      </form>
    </section>
  );
}

/** find a note on the grids you can see, and pick it */
function NotePicker({ find, onPick, onClose }: { find(q: string): Promise<NoteLink[]>; onPick(n: NoteLink): void; onClose(): void }) {
  const [q, setQ] = useState("");
  const [notes, setNotes] = useState<NoteLink[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    let live = true;
    const h = setTimeout(() => void find(q).then((n) => live && setNotes(n), () => live && setNotes([])), 160);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [q, find]);
  const list = useMemo(() => notes ?? [], [notes]);
  return (
    <div className="today-picker" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <input ref={input} className="today-field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a note…" aria-label="Find a note to link" />
      {notes && list.length === 0 && <p className="today-empty is-short">No notes match.</p>}
      {list.map((n) => (
        <button key={`${n.board}:${n.objectId}`} type="button" className="today-picker-row" onClick={() => onPick(n)}>
          <span className="today-picker-title">{n.title}</span>
          <span className="today-note-where">{n.boardName}</span>
        </button>
      ))}
    </div>
  );
}
