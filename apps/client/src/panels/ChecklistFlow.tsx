/**
 * A checklist drawn as a flow (2026-12-11, Josh: "create new primitives such as rules cards and test cards … render
 * them in a way that makes it easy to understand the UL certification rules, and the tests that we are running to
 * verify them … show how it's splitting into multiple objects into the group, create distinct terminals using this
 * flow language and places where data is splitting, when rolling over the lines have context menus that show up to
 * indicate the data that is flowing through them").
 *
 * Read left to right: the rows that came in on the `parts` port stand as a terminal at the top; a trunk runs down
 * the left and splits at a junction for every rule; each rule card takes the rows its scope covers (said on the card
 * and on its lane) and splits again into its test cards; each test card says how many of those rows pass and fail,
 * live, and names the first that fail. A lane is a highway: a light solid road with a light solid line on it, and,
 * while the card is picked or under the pointer, solid segments running along it where rows flow (never dots). Its
 * width grows with its share of the rows. Rolled over, a lane brightens, the rest step back, and a card over it says
 * what flows through it: how many rows, by what scope or test, and the first of them.
 *
 * The lanes are one SVG over the column, drawn from where the cards are (measured, in the card's own unscaled
 * pixels, so the grid's zoom never bends them). Pure geometry is `lanePath`.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CHECK_HAZARDS, CHECK_STATE_WORD, HAZARD_WORD, hazardOf, rowLabel, scopeWords, testsByRule, testWords, type CheckFocus, type CheckHazard, type CheckItem, type CheckRow, type CheckState, type CheckTest, type ChecklistRun } from "@foundation/protocol";
import { HazardIcon } from "./HazardIcon";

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
   *  shared run to its tests) are drawn by the lanes over them, and answer for the whole split when rolled over */
  kind: "trunk" | "split" | "bus" | "fork";
  /** what is drawn ("" for the bus and a fork) */
  d: string;
  /** what answers the pointer: only the lane's own leg, so a shared run never speaks for one lane */
  hit: string;
  /** its share of the rows that came in, 0..1 */
  share: number;
  rows: number;
}

interface Junction {
  id: string;
  x: number;
  y: number;
  /** how many ways it splits */
  ways: number;
}

/** an orthogonal lane with rounded corners: out along y0, down (or up) at x1, in along y1 */
export function lanePath(x0: number, y0: number, x1: number, y1: number, x2: number, r = 8): string {
  if (Math.abs(y1 - y0) < 0.5) return `M${x0} ${y0}H${x2}`;
  const k = Math.min(r, Math.abs(y1 - y0) / 2, Math.abs(x1 - x0), Math.abs(x2 - x1));
  const dy = Math.sign(y1 - y0);
  return `M${x0} ${y0}H${x1 - k}Q${x1} ${y0} ${x1} ${y0 + dy * k}V${y1 - dy * k}Q${x1} ${y1} ${x1 + k} ${y1}H${x2}`;
}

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
  const [geo, setGeo] = useState<{ lanes: Lane[]; junctions: Junction[]; w: number; h: number }>({ lanes: [], junctions: [], w: 0, h: 0 });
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
      const junctions: Junction[] = [];
      const src = at("[data-ck-source]");
      const trunkX = 12;
      const feeds: Array<{ id: string; y: number; x: number; rows: number }> = [];
      for (const r of rules) {
        const c = at(`[data-ck-node="${r.id}"]`);
        if (c) feeds.push({ id: r.id, y: c.y + 22, x: c.x, rows: run.rules.get(r.id)?.length ?? total });
      }
      for (const t of loose) {
        const c = at(`[data-ck-node="${t.id}"]`);
        if (c) feeds.push({ id: t.id, y: c.y + 22, x: c.x, rows: run.tests.get(t.id)?.checked ?? total });
      }
      if (src) {
        const y0 = src.y + src.h / 2;
        for (const f of feeds)
          lanes.push({
            id: `in:${f.id}`,
            to: f.id,
            kind: "trunk",
            d: `M${src.x + 10} ${y0}H${trunkX + 8}Q${trunkX} ${y0} ${trunkX} ${y0 + 8}V${f.y - 8}Q${trunkX} ${f.y} ${trunkX + 8} ${f.y}H${f.x}`,
            hit: `M${trunkX + 6} ${f.y}H${f.x}`,
            share: total ? f.rows / total : 0,
            rows: f.rows,
          });
        const last = feeds[feeds.length - 1];
        if (last) lanes.push({ id: "bus", to: "", kind: "bus", d: "", hit: `M${src.x + 10} ${y0}H${trunkX}V${last.y}`, share: 1, rows: total });
        feeds.forEach((f, n) => n < feeds.length - 1 && junctions.push({ id: `j:${f.id}`, x: trunkX, y: f.y, ways: 2 }));
      }
      for (const r of rules) {
        const c = at(`[data-ck-node="${r.id}"]`);
        const tests = byRule.get(r.id) ?? [];
        if (!c || !tests.length) continue;
        const ruleRows = run.rules.get(r.id)?.length ?? 0;
        const y0 = c.y + 22;
        const x0 = c.x + c.w;
        let splitX = x0 + 22;
        const ends: Array<{ id: string; x: number; y: number }> = [];
        for (const t of tests) {
          const tc = at(`[data-ck-node="${t.id}"]`);
          if (tc) {
            ends.push({ id: t.id, x: tc.x, y: tc.y + 22 });
            splitX = Math.min(splitX, tc.x - 14);
          }
        }
        // tests beside the rule: out of its right edge; stacked under it (a narrow card): down out of its foot
        const under = ends.length > 0 && ends[0].x < x0;
        const share = total ? ruleRows / total : 0;
        for (const e of ends) {
          const d = under ? `M${c.x + 12} ${c.y + c.h}V${e.y - 8}Q${c.x + 12} ${e.y} ${c.x + 20} ${e.y}H${e.x}` : lanePath(x0, y0, splitX, e.y, e.x);
          const hit = under ? `M${c.x + 18} ${e.y}H${e.x}` : `M${splitX + 6} ${e.y}H${e.x}`;
          lanes.push({ id: `split:${e.id}`, to: e.id, kind: "split", d, hit, share, rows: run.tests.get(e.id)?.checked ?? ruleRows });
        }
        if (ends.length) {
          const ys = ends.map((e) => e.y);
          const hit = under ? `M${c.x + 12} ${c.y + c.h}V${Math.max(...ys)}` : `M${x0} ${y0}H${splitX}M${splitX} ${Math.min(y0, ...ys)}V${Math.max(y0, ...ys)}`;
          lanes.push({ id: `fork:${r.id}`, to: r.id, kind: "fork", d: "", hit, share, rows: ruleRows });
        }
        if (ends.length > 1) junctions.push(under ? { id: `s:${r.id}`, x: c.x + 12, y: ends[0].y, ways: ends.length } : { id: `s:${r.id}`, x: splitX, y: y0, ways: ends.length });
      }
      const next = { lanes, junctions, w: el.offsetWidth, h: el.offsetHeight };
      setGeo((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items, run, rules, loose, byRule, total]);

  const testOf = (rule: string | null | undefined, test: string) => Boolean(rule && byRule.get(rule)?.some((t) => t.id === test));
  const lit = (l: Lane) =>
    hot?.lane.id === l.id ||
    hotNode === l.to ||
    (l.kind === "split" && testOf(hotNode, l.to)) ||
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
    <div className="ckflow" data-ckflow>
      <div className="ckflow-body" ref={body}>
        <svg className={`ckflow-lanes${anyLit ? " is-lit" : ""}`} width={geo.w} height={geo.h} aria-hidden>
          {geo.lanes
            .filter((l) => l.d)
            .map((l) => {
              const w = 1.4 + 2.6 * Math.min(1, l.share);
              return (
                <g key={l.id} className={`ckflow-lane is-${l.kind}${l.rows ? " is-flowing" : " is-dry"}${lit(l) ? " is-hot" : ""}`} style={{ ["--lane-w" as string]: `${w}px` }}>
                  <path className="ckflow-road" d={l.d} />
                  <path className="ckflow-line" d={l.d} />
                  {l.rows > 0 && <path className="ckflow-flow" pathLength={100} d={l.d} />}
                </g>
              );
            })}
          {/* what answers the pointer: the shared runs first, each lane's own leg over them */}
          {[...geo.lanes.filter((l) => !l.d), ...geo.lanes.filter((l) => l.d)].map((l) => (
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
          {geo.junctions.map((j) => (
            <g key={j.id} className={`ckflow-junction${j.ways > 2 ? " is-wide" : ""}`} transform={`translate(${j.x} ${j.y})`}>
              <rect x={-4.5} y={-4.5} width={9} height={9} rx={2} transform="rotate(45)" />
            </g>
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
                <span className="ckflow-hazard-n">{plural(t.rules, "rule")}</span>
                {t.pass > 0 && <span className="ckflow-hazard-pass">{t.pass} pass</span>}
                {t.fail > 0 && <span className="ckflow-hazard-fail">{t.fail} fail</span>}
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
              const passing = tests.filter((t) => state(t) === "pass").length;
              return (
                <div key={r.id} className="ckflow-row">
                  <article className={`ckflow-card is-rule${hotNode === r.id ? " is-hot" : ""}`} data-state={state(r)} data-hazard={h ?? "rule"} {...nodeProps(r.id)}>
                    <span className="ckflow-terminal is-in" aria-hidden />
                    {tests.length > 0 && <span className="ckflow-terminal is-out" aria-hidden />}
                    <header className="ckflow-card-top">
                      <span className="ckflow-badge" data-tip={h ? HAZARD_WORD[h] : "Rule"}>
                        <HazardIcon hazard={h} />
                      </span>
                      <span className="ckflow-heading">
                        <span className="ckflow-kind">Rule{h && !("hazard" in g) ? ` · ${HAZARD_WORD[h]}` : ""}</span>
                        {r.clause && <span className="ckflow-clause">{r.clause}</span>}
                      </span>
                      <StatePill state={state(r)} />
                    </header>
                    <p className="ckflow-title">{r.title}</p>
                    {r.detail && <p className="ckflow-detail">{r.detail}</p>}
                    <dl className="ckflow-facts">
                      <dt>Covers</dt>
                      <dd>
                        {r.scope ? scopeWords(r.scope) : r.appliesTo ? r.appliesTo : "every row"}
                        {covered !== undefined && source ? <b> · {plural(covered, "row")}</b> : null}
                      </dd>
                      {r.scope && r.appliesTo && (
                        <>
                          <dt>Applies to</dt>
                          <dd>{r.appliesTo}</dd>
                        </>
                      )}
                      <dt>Verified by</dt>
                      <dd>
                        {tests.length ? (
                          <span className="ckflow-verified">
                            <span className="ckflow-pips" aria-hidden>
                              {tests.map((t) => (
                                <i key={t.id} data-state={state(t)} />
                              ))}
                            </span>
                            {passing} of {plural(tests.length, "test")} pass
                          </span>
                        ) : (
                          <span className="ckflow-none">no test yet</span>
                        )}
                      </dd>
                      {r.source && (
                        <>
                          <dt>From</dt>
                          <dd>
                            {r.source.url ? (
                              <a href={r.source.url} target="_blank" rel="noreferrer noopener">
                                {r.source.label}
                              </a>
                            ) : (
                              r.source.label
                            )}
                          </dd>
                        </>
                      )}
                    </dl>
                    {!tests.length && !readOnly && onState && <Presses item={r} state={state(r)} onState={onState} />}
                  </article>
                  <div className="ckflow-tests">
                    {tests.map((t) => (
                      <TestCard key={t.id} t={t} hazard={h} run={run} state={state(t)} hot={hotNode === t.id} readOnly={readOnly} onState={onState} parts={partsProps} {...nodeProps(t.id)} />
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
                  <TestCard key={t.id} t={t} hazard={hazards.get(t.id) ?? null} run={run} state={state(t)} hot={hotNode === t.id} readOnly={readOnly} onState={onState} parts={partsProps} {...nodeProps(t.id)} />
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

const OP_WORD: Record<CheckTest["op"], string> = { present: "filled in", is: "is", one_of: "one of", matches: "matches", at_least: "≥", at_most: "≤" };

/** a test as its parts: the column it reads, how, and against what */
function TestFormula({ test }: { test: CheckTest }) {
  return (
    <p className="ckflow-formula" aria-label={testWords(test)}>
      <span className="ckflow-formula-col">{test.column}</span>
      <span className="ckflow-formula-op">{OP_WORD[test.op]}</span>
      {test.op !== "present" && test.value && <span className="ckflow-formula-val">{test.value}</span>}
    </p>
  );
}

/** a state as a dot and its word */
function StatePill({ state }: { state: CheckState }) {
  return (
    <span className="ckflow-state" data-state={state}>
      <i aria-hidden />
      {CHECK_STATE_WORD[state]}
    </span>
  );
}

interface PartsProps {
  of: (row: CheckRow) => string;
  enter: (part: string) => void;
  leave: (part: string) => void;
  press: (part: string) => void;
  picked: (part: string) => boolean;
}

function TestCard({ t, hazard, run, state, hot, readOnly, onState, parts, ...rest }: { t: CheckItem; hazard: CheckHazard | null; run: ChecklistRun; state: CheckState; hot: boolean; readOnly?: boolean; onState?: (item: string, state: CheckState) => void; parts?: PartsProps } & Record<string, unknown>) {
  const r = run.tests.get(t.id);
  return (
    <article className={`ckflow-card is-test${hot ? " is-hot" : ""}`} data-state={state} data-hazard={hazard ?? "rule"} {...rest}>
      <span className="ckflow-terminal is-in" aria-hidden />
      <header className="ckflow-card-top">
        <span className="ckflow-badge is-small" data-tip={hazard ? HAZARD_WORD[hazard] : "Test"}>
          <HazardIcon hazard={hazard} size={14} />
        </span>
        <span className="ckflow-heading">
          <span className="ckflow-kind">Test</span>
          {t.clause && <span className="ckflow-clause">{t.clause}</span>}
        </span>
        {run.live.has(t.id) && <span className="ckflow-live">live</span>}
        <StatePill state={state} />
      </header>
      <p className="ckflow-title">{t.title}</p>
      {t.test && <TestFormula test={t.test} />}
      {t.detail && <p className="ckflow-detail">{t.detail}</p>}
      {r && r.checked > 0 && (
        <div className="ckflow-result">
          <div className="ckflow-meter" aria-label={`${r.pass} of ${r.checked} pass`}>
            <i className="is-pass" style={{ width: `${pct(r.pass, r.checked)}%` }} />
            <i className="is-fail" style={{ width: `${pct(r.fail, r.checked)}%` }} />
          </div>
          <p className="ckflow-count">
            <b>{r.pass}</b> of {plural(r.checked, "row")} pass{r.fail ? <em> · {r.fail} fail</em> : null}
            <span className="ckflow-pct">{pct(r.pass, r.checked)}%</span>
          </p>
          {r.failing.length > 0 && (
            <ul className="ckflow-failing">
              {r.failing.slice(0, 3).map((f, n) => {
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
              {r.fail > 3 && <li className="is-more">+{r.fail - 3} more</li>}
            </ul>
          )}
        </div>
      )}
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
