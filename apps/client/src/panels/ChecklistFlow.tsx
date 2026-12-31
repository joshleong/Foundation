/**
 * A checklist drawn as a flow (2026-12-11, Josh: "create new primitives such as rules cards and test cards … render
 * them in a way that makes it easy to understand the UL certification rules, and the tests that we are running to
 * verify them … show how it's splitting into multiple objects into the group"; drawn again 2026-12-31: "we can do better
 * design for the UL cards and data connections").
 *
 * Read left to right: the rows that came in on the `parts` port, a line down the left with a branch to every rule, and
 * out of each rule a curve to each of its tests. A rule says what must be true, in the largest type here, and how many
 * parts it covers. A test answers: how many of those parts pass, as a figure, and every part it read as a mark in the
 * table's own order, so where the failures are is seen before a name is read. A curve is in its test's tone.
 *
 * Nothing moves at rest. Pointing at a rule or a test sends the light down its own lines, from the rows to the rule and
 * then on to its tests (shell/flowScore.ts, the grid's own); so do new rows, once. A line pointed at says what flows
 * through it: how many rows, by what scope or test, and the first of them.
 *
 * Drawn small (far-detail), each card says its one thing at a size that still reads: a rule its title, a test its figure.
 *
 * The lines are one SVG under the cards, drawn from where the cards are (measured, in the card's own unscaled pixels, so
 * the grid's zoom never bends them).
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CHECK_HAZARDS, CHECK_STATE_WORD, HAZARD_WORD, hazardOf, rowLabel, scopeWords, testsByRule, testWords, type CheckFocus, type CheckHazard, type CheckItem, type CheckRow, type CheckState, type CheckTest, type ChecklistRun } from "@foundation/protocol";
import { HazardIcon } from "./HazardIcon";
import { playFlow } from "../shell/flowPlayer";
import { amountOf } from "../shell/flowScore";

export interface FlowSource {
  /** the card the rows came from ("Critical components") */
  name: string;
  /** "live from PartForm", "a table on this grid" */
  how?: string;
}

interface Lane {
  id: string;
  /** the rule or test it feeds (a fork: the rule that splits; the bus: none) */
  to: string;
  /** trunk: the rows to one rule; split: a rule's rows to one test. The bus (the shared trunk) and a fork (a rule's
   *  shared start to its tests) answer for the whole split when rolled over */
  kind: "trunk" | "split" | "bus" | "fork";
  /** what is drawn ("" for a fork) */
  d: string;
  /** the whole way its rows come, which their light runs ("" for the bus and a fork) */
  way: string;
  /** what answers the pointer: only the lane's own leg, so a shared run never speaks for one lane */
  hit: string;
  /** its share of the rows that came in, 0..1 */
  share: number;
  rows: number;
}

/** out of one card level and into the next level, one bend each way */
export function curve(x0: number, y0: number, x1: number, y1: number): string {
  const k = (x1 - x0) / 2;
  return Math.abs(y1 - y0) < 0.5 ? `M${x0} ${y0}H${x1}` : `M${x0} ${y0}C${x0 + k} ${y0} ${x1 - k} ${y1} ${x1} ${y1}`;
}
/** down a trunk at `x` and off it to the right at `y` */
const branch = (x: number, y: number, to: number, r = 14) => `V${y - r}Q${x} ${y} ${x + r} ${y}H${to}`;
/** where on a card's side its lines meet it */
const MEETS = 24;

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function ChecklistFlow({
  items,
  run,
  source,
  rows,
  readOnly,
  onState,
  focus = null,
  onFocus,
  onHover,
  partOf,
}: {
  items: readonly CheckItem[];
  run: ChecklistRun;
  source: FlowSource | null;
  /** the rows that came in, to name the first of them on a lane */
  rows: ReadonlyArray<Record<string, string>>;
  readOnly?: boolean;
  onState?: (item: string, state: CheckState) => void;
  /** with a model beside it (ChecklistModel.tsx): what is picked, a press that picks, and what is under the pointer */
  focus?: CheckFocus;
  onFocus?: (f: CheckFocus) => void;
  onHover?: (f: CheckFocus) => void;
  /** a row's part, as the model names it */
  partOf?: (row: CheckRow) => string;
}) {
  const { byRule, loose } = useMemo(() => testsByRule(items), [items]);
  const rules = useMemo(() => items.filter((i) => i.kind === "rule"), [items]);
  const hazards = useMemo(() => new Map(items.map((i) => [i.id, hazardOf(i, items)] as const)), [items]);
  // grouped by their standard; a list with no standards, by what each rule guards against (flame first)
  const groups = useMemo(() => {
    const out = new Map<string, { hazard?: CheckHazard | null; rules: CheckItem[] }>();
    const byHazard = !rules.some((r) => r.group?.trim());
    const order = (r: CheckItem) => {
      const h = hazards.get(r.id) ?? null;
      return h ? CHECK_HAZARDS.indexOf(h) : CHECK_HAZARDS.length;
    };
    for (const r of byHazard ? [...rules].sort((a, b) => order(a) - order(b)) : rules) {
      const h = hazards.get(r.id) ?? null;
      const g = byHazard ? (h ? HAZARD_WORD[h] : "Other rules") : (r.group?.trim() ?? "");
      if (!out.has(g)) out.set(g, { ...(byHazard ? { hazard: h } : {}), rules: [] });
      out.get(g)!.rules.push(r);
    }
    return [...out.entries()];
  }, [rules, hazards]);
  // what the card guards against, at a glance: each hazard, how many rules, how many pass and fail
  const tally = useMemo(() => {
    const out = new Map<CheckHazard | null, { rules: number; pass: number; fail: number; open: number }>();
    for (const r of rules) {
      const h = hazards.get(r.id) ?? null;
      const t = out.get(h) ?? { rules: 0, pass: 0, fail: 0, open: 0 };
      const s = run.state.get(r.id) ?? r.state;
      t.rules++;
      if (s === "pass") t.pass++;
      else if (s === "fail") t.fail++;
      else if (s === "open") t.open++;
      out.set(h, t);
    }
    return [...out.entries()].sort(([a], [b]) => (a ? CHECK_HAZARDS.indexOf(a) : 99) - (b ? CHECK_HAZARDS.indexOf(b) : 99));
  }, [rules, hazards, run]);

  const body = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<{ lanes: Lane[]; w: number; h: number }>({ lanes: [], w: 0, h: 0 });
  const [hot, setHot] = useState<{ lane: Lane; x: number; y: number } | null>(null);
  const [hotNode, setHotNode] = useState<string | null>(null);
  const [hotHazard, setHotHazard] = useState<CheckHazard | null>(null);
  const [hotPart, setHotPart] = useState<string | null>(null);
  // what the pointer is on, for the model: a failing part over its test, a hazard, a card
  const hoverKey = hotPart ? `p:${hotPart}` : hotHazard ? `h:${hotHazard}` : hotNode ? `i:${hotNode}` : "";
  useEffect(() => {
    if (!onHover) return;
    onHover(hotPart ? { part: hotPart } : hotHazard ? { hazard: hotHazard } : hotNode ? { item: hotNode } : null);
  }, [hoverKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const picks = Boolean(onFocus);
  const same = (a: CheckFocus, b: CheckFocus) => JSON.stringify(a) === JSON.stringify(b);
  /** a press on a card (not on its buttons or links) picks it for the model, and again puts it down */
  const pick = (f: CheckFocus) => (e: { target: EventTarget }) => {
    if (!onFocus || (e.target as Element).closest("button,a,input")) return;
    onFocus(same(focus, f) ? null : f);
  };
  const focused = (f: CheckFocus) => picks && same(focus, f);
  const total = run.total;

  // where the cards are, in the column's own pixels: the lanes follow them
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const k = el.offsetWidth ? box.width / el.offsetWidth : 1; // the grid's zoom
      const at = (sel: string) => {
        const n = el.querySelector<HTMLElement>(sel);
        if (!n) return null;
        const r = n.getBoundingClientRect();
        return { x: (r.left - box.left) / k, y: (r.top - box.top) / k, w: r.width / k, h: r.height / k };
      };
      const lanes: Lane[] = [];
      const src = at("[data-ck-source]");
      const trunkX = 12;
      const feeds: Array<{ id: string; y: number; x: number; rows: number }> = [];
      for (const r of rules) {
        const c = at(`[data-ck-node="${r.id}"]`);
        if (c) feeds.push({ id: r.id, y: c.y + MEETS, x: c.x, rows: run.rules.get(r.id)?.length ?? total });
      }
      for (const t of loose) {
        const c = at(`[data-ck-node="${t.id}"]`);
        if (c) feeds.push({ id: t.id, y: c.y + MEETS, x: c.x, rows: run.tests.get(t.id)?.checked ?? total });
      }
      if (src) {
        const y0 = src.y + src.h;
        for (const f of feeds)
          lanes.push({
            id: `in:${f.id}`,
            to: f.id,
            kind: "trunk",
            d: `M${trunkX} ${f.y - 14}${branch(trunkX, f.y, f.x)}`,
            way: `M${trunkX} ${y0}${branch(trunkX, f.y, f.x)}`,
            hit: `M${trunkX + 6} ${f.y}H${f.x}`,
            share: total ? f.rows / total : 0,
            rows: f.rows,
          });
        const last = feeds[feeds.length - 1];
        if (last) lanes.unshift({ id: "bus", to: "", kind: "bus", d: `M${trunkX} ${y0}V${last.y - 14}`, way: "", hit: `M${trunkX} ${y0}V${last.y}`, share: 1, rows: total });
      }
      for (const r of rules) {
        const c = at(`[data-ck-node="${r.id}"]`);
        const tests = byRule.get(r.id) ?? [];
        if (!c || !tests.length) continue;
        const ruleRows = run.rules.get(r.id)?.length ?? 0;
        const y0 = c.y + MEETS;
        const x0 = c.x + c.w;
        const ends: Array<{ id: string; x: number; y: number }> = [];
        for (const t of tests) {
          const tc = at(`[data-ck-node="${t.id}"]`);
          if (tc) ends.push({ id: t.id, x: tc.x, y: tc.y + MEETS });
        }
        // tests beside the rule: out of its right edge; stacked under it (a narrow card): down out of its foot
        const under = ends.length > 0 && ends[0].x < x0;
        const share = total ? ruleRows / total : 0;
        for (const e of ends) {
          const d = under ? `M${c.x + 14} ${c.y + c.h}${branch(c.x + 14, e.y, e.x, 10)}` : curve(x0, y0, e.x, e.y);
          const hit = under ? `M${c.x + 24} ${e.y}H${e.x}` : d;
          lanes.push({ id: `split:${e.id}`, to: e.id, kind: "split", d, way: d, hit, share, rows: run.tests.get(e.id)?.checked ?? ruleRows });
        }
        if (ends.length > 1) {
          const hit = under ? `M${c.x + 14} ${c.y + c.h}V${Math.max(...ends.map((e) => e.y))}` : `M${x0} ${y0}h14`;
          lanes.push({ id: `fork:${r.id}`, to: r.id, kind: "fork", d: "", way: "", hit, share, rows: ruleRows });
        }
      }
      const next = { lanes, w: el.offsetWidth, h: el.offsetHeight };
      setGeo((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items, run, rules, loose, byRule, total]);

  // new rows send one light down every line that carries any
  const [sending, setSending] = useState(false);
  const had = useRef(rows);
  useEffect(() => {
    if (had.current === rows) return;
    had.current = rows;
    setSending(true);
    const t = window.setTimeout(() => setSending(false), 1200);
    return () => window.clearTimeout(t);
  }, [rows]);
  const lanesEl = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!lanesEl.current) return;
    return playFlow(lanesEl.current, {
      awake: ".ckflow-lane.is-flowing:is(.is-hot, .is-sending)",
      path: ".ckflow-way",
      host: ".ckflow-light",
      score: (g) => ({ amount: amountOf(Array.from({ length: Number(g.dataset.rows) })) }),
      // on to its tests as it lands at the rule, and all of it round again together
      phase: (g) => (g.classList.contains("is-split") ? -0.95 : 0),
      every: () => 3.6,
    });
  }, []);

  const testOf = (rule: string | null | undefined, test: string) => Boolean(rule && byRule.get(rule)?.some((t) => t.id === test));
  /** the rule a test's rows come through */
  const ruleOf = (test: string | null) => (test ? (items.find((i) => i.id === test)?.verifies ?? null) : null);
  const lit = (l: Lane) =>
    hot?.lane.id === l.id ||
    hotNode === l.to ||
    (l.kind === "split" && testOf(hotNode, l.to)) ||
    (l.kind === "trunk" && ruleOf(hotNode) === l.to) ||
    (hot?.lane.kind === "split" && l.kind === "trunk" && ruleOf(hot.lane.to) === l.to) ||
    (hot?.lane.kind === "bus" && l.kind === "trunk") ||
    (hot?.lane.kind === "fork" && l.kind === "split" && testOf(hot.lane.to, l.to));
  const anyLit = hot !== null || hotNode !== null;

  const nodeProps = (id: string) => ({
    "data-ck-node": id,
    onPointerEnter: () => setHotNode(id),
    onPointerLeave: () => setHotNode((h) => (h === id ? null : h)),
    ...(picks ? { onClick: pick({ item: id }), "data-focus": focused({ item: id }) || undefined } : {}),
  });

  const state = (i: CheckItem) => run.state.get(i.id) ?? i.state;
  // a failing part named on a test: pointed at, it lights in the model; pressed, it is picked there
  const partsProps: PartsProps | undefined =
    picks && partOf
      ? {
          of: partOf,
          enter: (p) => setHotPart(p),
          leave: (p) => setHotPart((x) => (x === p ? null : x)),
          press: (p) => onFocus?.(same(focus, { part: p }) ? null : { part: p }),
          picked: (p) => focused({ part: p }),
        }
      : undefined;

  return (
    <div className="ckflow" data-ckflow data-far-own>
      <div className="ckflow-body" ref={body}>
        <svg ref={lanesEl} className={`ckflow-lanes${anyLit ? " is-lit" : ""}`} width={geo.w} height={geo.h} aria-hidden>
          {geo.lanes
            .filter((l) => l.d)
            .map((l) => {
              const of = l.kind === "split" ? items.find((i) => i.id === l.to) : undefined;
              return (
                <g
                  key={l.id}
                  className={`ckflow-lane is-${l.kind}${l.rows ? " is-flowing" : " is-dry"}${lit(l) ? " is-hot" : ""}${sending ? " is-sending" : ""}`}
                  data-state={of && state(of)}
                  data-rows={l.rows}
                >
                  <path className="ckflow-line" d={l.d} strokeWidth={(1.25 + 1.5 * Math.min(1, l.share)).toFixed(2)} />
                  {l.way && <path className="ckflow-way" d={l.way} />}
                  <g className="ckflow-light" />
                </g>
              );
            })}
          {/* what answers the pointer: the shared runs first, each lane's own leg over them */}
          {[...geo.lanes.filter((l) => !l.way), ...geo.lanes.filter((l) => l.way)].map((l) => (
            <path
              key={`hit:${l.id}`}
              className="ckflow-hit"
              d={l.hit}
              data-ck-lane={l.kind}
              onPointerEnter={(e) => {
                const r = body.current!.getBoundingClientRect();
                const k = body.current!.offsetWidth ? r.width / body.current!.offsetWidth : 1;
                setHot({ lane: l, x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k });
              }}
              onPointerLeave={() => setHot((h) => (h?.lane.id === l.id ? null : h))}
            />
          ))}
        </svg>

        {source && (
          <div className="ckflow-source" data-ck-source>
            <span className="ckflow-terminal is-out" aria-hidden />
            <span className="ckflow-source-name">{source.name}</span>
            <span className="ckflow-source-rows">{plural(total, "row")}</span>
            {source.how && <span className="ckflow-source-how">{source.how}</span>}
          </div>
        )}
        {!source && <p className="ckflow-dry">No rows wired in: wire a table into its parts port and every rule and test runs on its rows.</p>}

        {tally.length > 0 && (
          <ul className="ckflow-overview" aria-label="What these rules guard against">
            {tally.map(([h, t]) => (
              <li
                key={h ?? "rule"}
                className="ckflow-hazard"
                data-fail={t.fail > 0 || undefined}
                {...(picks && h
                  ? { onClick: pick({ hazard: h }), onPointerEnter: () => setHotHazard(h), onPointerLeave: () => setHotHazard((x) => (x === h ? null : x)), "data-focus": focused({ hazard: h }) || undefined, "data-pickable": true }
                  : {})}
              >
                <HazardIcon hazard={h} />
                <span className="ckflow-hazard-word">{h ? HAZARD_WORD[h] : "Other"}</span>
                <span className="ckflow-pips" role="img" aria-label={`${plural(t.rules, "rule")}: ${t.pass} pass, ${t.fail} fail`} data-tip={`${plural(t.rules, "rule")} · ${t.pass} pass · ${t.fail} fail`}>
                  {(["fail", "open", "pass"] as const).flatMap((s) => Array.from({ length: t[s] }, (_, n) => <i key={s + n} data-state={s} />))}
                </span>
              </li>
            ))}
          </ul>
        )}

        {groups.map(([group, g]) => (
          <section key={group || "-"} className="ckflow-group">
            {group && (
              <h4 className="ckflow-group-name">
                {"hazard" in g && <HazardIcon hazard={g.hazard ?? null} size={14} />}
                {group}
              </h4>
            )}
            {g.rules.map((r) => {
              const tests = byRule.get(r.id) ?? [];
              const covered = run.rules.get(r.id)?.length;
              const h = hazards.get(r.id) ?? null;
              return (
                <div key={r.id} className="ckflow-row">
                  <article className={`ckflow-card is-rule${hotNode === r.id ? " is-hot" : ""}`} data-state={state(r)} data-hazard={h ?? "rule"} {...nodeProps(r.id)}>
                    <span className="ckflow-terminal is-in" aria-hidden />
                    {tests.length > 0 && <span className="ckflow-terminal is-out" aria-hidden />}
                    <header className="ckflow-card-top">
                      <span className="ckflow-badge" data-tip={h ? HAZARD_WORD[h] : "Rule"}>
                        <HazardIcon hazard={h} />
                      </span>
                      <span className="ckflow-clause">{r.clause ?? (h && !("hazard" in g) ? HAZARD_WORD[h] : "Rule")}</span>
                      <StateMark state={state(r)} />
                    </header>
                    <p className="ckflow-title">{r.title}</p>
                    {r.detail && <p className="ckflow-detail">{r.detail}</p>}
                    <footer className="ckflow-foot">
                      <span>
                        {covered !== undefined && source ? <b>{plural(covered, "row")} · </b> : null}
                        {r.scope ? scopeWords(r.scope) : r.appliesTo ? r.appliesTo : "every row"}
                        {r.scope && r.appliesTo ? ` · ${r.appliesTo}` : ""}
                      </span>
                      {!tests.length && <span className="ckflow-none">no test yet</span>}
                      {r.source &&
                        (r.source.url ? (
                          <a href={r.source.url} target="_blank" rel="noreferrer noopener" data-tip={`Read in ${r.source.label}`}>
                            Source ↗
                          </a>
                        ) : (
                          <span>{r.source.label}</span>
                        ))}
                    </footer>
                    {!tests.length && !readOnly && onState && <Presses item={r} state={state(r)} onState={onState} />}
                    <span className="ckflow-glance" data-ink-kept aria-hidden>
                      <HazardIcon hazard={h} size={26} />
                      <b>{r.title}</b>
                    </span>
                  </article>
                  <div className="ckflow-tests">
                    {tests.map((t) => (
                      <TestCard key={t.id} t={t} covers={run.rules.get(r.id) ?? rows} run={run} state={state(t)} hot={hotNode === t.id} readOnly={readOnly} onState={onState} parts={partsProps} {...nodeProps(t.id)} />
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        ))}
        {loose.length > 0 && (
          <section className="ckflow-group">
            <h4 className="ckflow-group-name">Tests on every row</h4>
            <div className="ckflow-row is-loose">
              <div className="ckflow-tests">
                {loose.map((t) => (
                  <TestCard key={t.id} t={t} covers={rows} run={run} state={state(t)} hot={hotNode === t.id} readOnly={readOnly} onState={onState} parts={partsProps} {...nodeProps(t.id)} />
                ))}
              </div>
            </div>
          </section>
        )}

        {hot && <LaneCard lane={hot.lane} x={hot.x} y={hot.y} items={items} run={run} rows={rows} source={source} />}
      </div>
    </div>
  );
}

const OP_WORD: Record<CheckTest["op"], string> = { present: "is filled in", is: "is", one_of: "is one of", matches: "matches", at_least: "is at least", at_most: "is at most" };

/** a test as a sentence: the column it reads, how, and against what */
function TestFormula({ test }: { test: CheckTest }) {
  return (
    <p className="ckflow-formula" aria-label={testWords(test)}>
      <b>{test.column}</b> {OP_WORD[test.op]} {test.op !== "present" && test.value && <b>{test.value}</b>}
    </p>
  );
}

/** a state: its mark (a tick, a cross, a ring) in its tone, and its word */
function StateMark({ state }: { state: CheckState }) {
  return (
    <span className="ckflow-state" data-state={state}>
      <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {state === "pass" ? <path d="M3 7.4 5.8 10 11 4.4" /> : state === "fail" ? <path d="M3.8 3.8l6.4 6.4M10.2 3.8l-6.4 6.4" /> : state === "na" ? <path d="M3.5 7h7" /> : <circle cx="7" cy="7" r="4" />}
      </svg>
      {CHECK_STATE_WORD[state]}
    </span>
  );
}

/** past this many parts a test's answer is a bar: a mark each would be too small to point at */
const MARKS = 90;

/** every part a test read, in the table's order: a mark each, in its tone. Past MARKS (or where not every failure is
 *  known by name) the two shares as a bar */
function RowMap({ covers, r, parts }: { covers: readonly CheckRow[]; r: NonNullable<ReturnType<ChecklistRun["tests"]["get"]>>; parts?: PartsProps }) {
  const failed = useMemo(() => new Map(r.failing.map((f) => [f.row, f])), [r]);
  if (r.checked > MARKS || r.fail > r.failing.length || covers.length !== r.checked)
    return (
      <div className="ckflow-meter" role="img" aria-label={`${r.pass} of ${r.checked} pass`} style={{ ["--pass" as string]: `${pct(r.pass, r.checked)}%` }} />
    );
  return (
    <div className="ckflow-map" role="img" aria-label={`${r.pass} of ${r.checked} pass`}>
      {covers.map((row, n) => {
        const f = failed.get(row);
        const part = parts?.of(row) ?? "";
        return (
          <i
            key={n}
            data-state={f ? "fail" : "pass"}
            data-tip={f ? `${f.label}: ${f.value || "empty"}` : part || undefined}
            data-focus={(parts && part && parts.picked(part)) || undefined}
            {...(parts && part ? { onPointerEnter: () => parts.enter(part), onPointerLeave: () => parts.leave(part), onClick: (e: { stopPropagation(): void }) => (e.stopPropagation(), parts.press(part)) } : {})}
          />
        );
      })}
    </div>
  );
}

interface PartsProps {
  of: (row: CheckRow) => string;
  enter: (part: string) => void;
  leave: (part: string) => void;
  press: (part: string) => void;
  picked: (part: string) => boolean;
}

function TestCard({ t, covers, run, state, hot, readOnly, onState, parts, ...rest }: { t: CheckItem; covers: readonly CheckRow[]; run: ChecklistRun; state: CheckState; hot: boolean; readOnly?: boolean; onState?: (item: string, state: CheckState) => void; parts?: PartsProps } & Record<string, unknown>) {
  const r = run.tests.get(t.id);
  const read = r && r.checked > 0 ? r : null;
  return (
    <article className={`ckflow-card is-test${hot ? " is-hot" : ""}`} data-state={state} {...rest}>
      <span className="ckflow-terminal is-in" aria-hidden />
      <header className="ckflow-card-top">
        <p className="ckflow-title">{t.title}</p>
        {read ? (
          <span className="ckflow-figure" data-tip={`${read.pass} of ${plural(read.checked, "row")} pass, live`}>
            <b>{read.pass}</b>/{read.checked}
          </span>
        ) : (
          <StateMark state={state} />
        )}
      </header>
      {(t.test || t.clause) && (
        <div className="ckflow-reads">
          {t.test && <TestFormula test={t.test} />}
          {t.clause && <span className="ckflow-clause">{t.clause}</span>}
        </div>
      )}
      {t.detail && <p className="ckflow-detail">{t.detail}</p>}
      {read && (
        <div className="ckflow-result">
          <RowMap covers={covers} r={read} parts={parts} />
          {read.failing.length > 0 && (
            <ul className="ckflow-failing" aria-label="What fails">
              {read.failing.slice(0, 3).map((f, n) => {
                const part = parts?.of(f.row) ?? "";
                return (
                  <li
                    key={n}
                    {...(parts && part
                      ? {
                          "data-pickable": true,
                          "data-focus": parts.picked(part) || undefined,
                          onPointerEnter: () => parts.enter(part),
                          onPointerLeave: () => parts.leave(part),
                          onClick: (e: { stopPropagation(): void }) => (e.stopPropagation(), parts.press(part)),
                        }
                      : {})}
                  >
                    <span>{f.label}</span>
                    <em>{f.value || "empty"}</em>
                  </li>
                );
              })}
              {read.fail > 3 && <li className="is-more">and {read.fail - 3} more</li>}
            </ul>
          )}
        </div>
      )}
      <span className="ckflow-glance" data-ink-kept aria-hidden>
        {read ? (
          <b className="ckflow-figure">
            {read.pass}<i>/{read.checked}</i>
          </b>
        ) : (
          <StateMark state={state} />
        )}
        <span>{t.test?.column ?? t.title}</span>
      </span>
      {r && r.checked === 0 && <p className="ckflow-none">No rows in its rule's scope.</p>}
      {!run.live.has(t.id) && !readOnly && onState && <Presses item={t} state={state} onState={onState} />}
    </article>
  );
}

const PRESSES: Array<{ state: CheckState; mark: string; word: string }> = [
  { state: "pass", mark: "✓", word: "Passes" },
  { state: "fail", mark: "✕", word: "Fails" },
  { state: "na", mark: "–", word: "Doesn't apply" },
];

function Presses({ item, state, onState }: { item: CheckItem; state: CheckState; onState: (item: string, state: CheckState) => void }) {
  return (
    <span className="checklist-presses ckflow-presses">
      {PRESSES.map((p) => (
        <button
          key={p.state}
          type="button"
          className={`checklist-press is-${p.state}${state === p.state ? " is-on" : ""}`}
          aria-pressed={state === p.state}
          aria-label={state === p.state ? `${p.word}: press to open it again` : p.word}
          data-tip={state === p.state ? "Open it again" : p.word}
          onClick={() => onState(item.id, state === p.state ? "open" : p.state)}
        >
          {p.mark}
        </button>
      ))}
    </span>
  );
}

/** what flows through a lane, over it while it is rolled over */
function LaneCard({ lane, x, y, items, run, rows, source }: { lane: Lane; x: number; y: number; items: readonly CheckItem[]; run: ChecklistRun; rows: ReadonlyArray<Record<string, string>>; source: FlowSource | null }) {
  if (lane.kind === "bus") {
    const { loose } = testsByRule(items);
    const legs = [...items.filter((i) => i.kind === "rule"), ...loose];
    return (
      <div className="ckflow-tip" style={{ transform: `translate(${x + 14}px, ${y + 14}px)` }} data-ckflow-tip="bus" role="tooltip">
        <span className="ckflow-tip-route">{source?.name ?? "The rows"} → every rule</span>
        <b>{plural(run.total, "row")} in</b>
        <span>split {legs.length} ways</span>
        <ul className="ckflow-tip-rows">
          {legs.slice(0, 6).map((r) => (
            <li key={r.id} className="ckflow-tip-leg">
              <span>{r.title}</span>
              <b>{r.kind === "rule" ? (run.rules.get(r.id)?.length ?? run.total) : (run.tests.get(r.id)?.checked ?? run.total)}</b>
            </li>
          ))}
          {legs.length > 6 && <li className="is-more">+{legs.length - 6} more</li>}
        </ul>
      </div>
    );
  }
  const item = items.find((i) => i.id === lane.to);
  if (!item) return null;
  if (lane.kind === "fork") {
    const tests = testsByRule(items).byRule.get(item.id) ?? [];
    return (
      <div className="ckflow-tip" style={{ transform: `translate(${x + 14}px, ${y + 14}px)` }} data-ckflow-tip={lane.id} role="tooltip">
        <span className="ckflow-tip-route">rule → its tests</span>
        <b>
          {plural(lane.rows, "row")}, split {tests.length} ways
        </b>
        {item.scope && <span>where {scopeWords(item.scope)}</span>}
        <ul className="ckflow-tip-rows">
          {tests.map((t) => {
            const tr = run.tests.get(t.id);
            return (
              <li key={t.id} className="ckflow-tip-leg">
                <span>{t.test ? testWords(t.test) : t.title}</span>
                <b>{tr ? `${tr.pass}/${tr.checked}` : CHECK_STATE_WORD[t.state]}</b>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }
  const rule = item.kind === "rule" ? item : items.find((i) => i.id === item.verifies);
  const ruleRows = rule ? run.rules.get(rule.id) : undefined;
  const flowing = ruleRows ?? rows;
  const tr = run.tests.get(item.id);
  let lines: ReactNode;
  if (lane.kind === "trunk") {
    lines = (
      <>
        <span className="ckflow-tip-route">
          {source?.name ?? "The rows"} → {item.kind === "rule" ? "rule" : "test"}
        </span>
        <b>
          {plural(lane.rows, "row")} of {run.total}
        </b>
        <span>{item.kind === "rule" && item.scope ? `where ${scopeWords(item.scope)}` : "every row"}</span>
      </>
    );
  } else {
    lines = (
      <>
        <span className="ckflow-tip-route">rule → test</span>
        <b>{plural(lane.rows, "row")} checked</b>
        {item.test && <span>{testWords(item.test)}</span>}
        {tr && (
          <span className="ckflow-tip-count">
            {tr.pass} pass{tr.fail ? <em> · {tr.fail} fail</em> : null}
          </span>
        )}
      </>
    );
  }
  const names = flowing.slice(0, 4).map((r) => rowLabel(r, run.columns));
  return (
    <div className="ckflow-tip" style={{ transform: `translate(${x + 14}px, ${y + 14}px)` }} data-ckflow-tip={lane.id} role="tooltip">
      {lines}
      {names.length > 0 && (
        <ul className="ckflow-tip-rows">
          {names.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
          {flowing.length > names.length && <li className="is-more">+{flowing.length - names.length} more</li>}
        </ul>
      )}
      {tr && tr.failing.length > 0 && <span className="ckflow-tip-fail">First failing: {tr.failing[0].label}{tr.failing[0].value ? ` (${tr.failing[0].value})` : " (empty)"}</span>}
    </div>
  );
}
