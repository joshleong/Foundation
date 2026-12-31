/**
 * The plugins of the drawing editor, in its right side panel (docs/plugins.md): the ones added, the shelf they come from,
 * and the dials of the one in hand. A dial is seen on the sheet while it turns and written once, when it is let go.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dialValues, vectorPlaces, type MadeValue, type MadeValues, type VectorArt, type VectorMade, type VectorNode } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { toast } from "../state/ui";
import { Dials } from "./Dials";
import { fromClipboard, handedFromFile } from "./clip";
import { shapeId, takeStart } from "./drawings";
import { topmost, unionOf, type Change } from "./edit";
import { ScriptTrouble } from "./engine/engine";
import { handedOf, isSheet, madeChange, readsOf, takeApart, type Handed } from "./made";
import { addPlugin, bringPlugin, drawPlugin, pluginNow, useShelf, type Plugin } from "./plugins";

/** the drawing editor, as its side panel sees it (VectorEditor.tsx) */
export interface Editor {
  card: PanelMeta;
  /** the drawing as it is kept, without what a hand is in the middle of */
  nodes: readonly VectorNode[];
  art: VectorArt;
  picked: readonly string[];
  viewer: boolean;
  write(c: Change): boolean;
  /** what is seen on the sheet until it is written; null puts the kept drawing back */
  preview(c: Change | null): void;
  pick(ids: string[]): void;
  setArt(a: VectorArt): void;
}

export function PluginMark({ d }: { d?: string }) {
  return (
    <svg className="vector-plugin-mark" width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d ?? "M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM11 9v4M9 11h4"} />
    </svg>
  );
}

export function PluginPanel({ ed, open }: { ed: Editor; open: { dial: string; n: number } | null }) {
  const shelf = useShelf();
  const [finding, setFinding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const one = ed.picked.length === 1 ? ed.nodes.find((n) => n.id === ed.picked[0]) : undefined;
  const added = shelf.all.filter((p) => shelf.added.has(p.id));

  const use = async (p: Plugin) => {
    if (busy) return;
    if (p.about.kind === "stand") {
      ed.setArt({ ...ed.art, on: { by: p.id, v: p.about.version, with: dialValues(p.about) } });
      return;
    }
    setBusy(p.id);
    try {
      const id = shapeId();
      const made: VectorMade = { by: p.id, v: p.about.version, with: dialValues(p.about) };
      if (p.about.kind === "change") {
        const h = handedOf(ed.nodes, ed.picked);
        if (!h) return void toast("Pick the shapes it should work on first");
        const box = unionOf(topmost(ed.nodes, ed.picked).flatMap((n) => vectorPlaces(ed.nodes).get(n.id)?.box ?? []))!;
        made.with = { ...made.with, picked: h };
        const got = await drawPlugin(p, id, made.with, ed.art, h);
        if (ed.write(madeChange(ed.nodes, id, made, got, { at: [box.x, box.y], name: p.about.name, over: topmost(ed.nodes, ed.picked).map((n) => n.id) }))) ed.pick([id]);
        return;
      }
      // the first thing on an empty sheet sets its size: a label is a label's size
      const empty = ed.nodes.every((n) => isSheet(n, ed.art));
      const art = empty && p.about.size ? { ...p.about.size, mm: p.about.size.mm || undefined, on: ed.art.on } as VectorArt : ed.art;
      const got = await drawPlugin(p, id, made.with, art);
      const c = madeChange(ed.nodes, id, made, got, { at: [0, 0], name: p.about.name });
      const size = got.w && got.h ? { ...art, w: got.w, h: got.h } : art;
      if (size !== ed.art && empty) {
        ed.setArt(size);
        for (const n of ed.nodes) if (isSheet(n, ed.art)) c.put.push({ ...n, w: size.w, h: size.h });
      }
      if (ed.write(c)) ed.pick([id]);
    } catch (e) {
      toast(`${p.about.name}: ${(e as Error).message}`, "bad");
    } finally {
      setBusy(null);
    }
  };
  // a drawing asked for as a menu or a label starts as one
  const begin = useRef(use);
  begin.current = use;
  useEffect(() => {
    if (shelf.loading || !ed.nodes.length) return;
    const id = takeStart();
    const p = id && pluginNow(id);
    if (!p) return;
    addPlugin(p.id, true);
    void begin.current(p);
  }, [shelf.loading, ed.nodes.length]);
  const bring = async (f: File | undefined) => {
    if (!f) return;
    try {
      const p = await bringPlugin(f);
      toast(`${p.about.name} is added`, "ok");
      setFinding(false);
    } catch (e) {
      toast(`${f.name} isn't a plugin${e instanceof ScriptTrouble && e.line ? `, line ${e.line}` : ""}: ${(e as Error).message}`, "bad");
    }
  };

  if (one?.made) return <MadeDials key={one.id} ed={ed} group={one} made={one.made} open={open} />;

  const row = (p: Plugin) => {
    const has = shelf.added.has(p.id);
    const needs = p.about.kind === "change" && !ed.picked.length;
    return (
      <li key={p.id} className="vector-plugin" data-plugin={p.id}>
        <button type="button" className="vector-plugin-use" disabled={ed.viewer || busy !== null || needs} onClick={() => { if (!has) addPlugin(p.id, true); setFinding(false); void use(p); }}>
          <PluginMark d={p.about.mark} />
          <span>
            <b>{p.about.name}</b>
            <span>{needs ? "Pick shapes to use it on" : p.about.about}</span>
          </span>
        </button>
        {(finding || p.own) && <button type="button" className="f-pill" aria-pressed={has} onClick={() => addPlugin(p.id, !has)}>{has ? "Remove" : "Add"}</button>}
      </li>
    );
  };
  const looking = finding || !added.length;
  // what makes something first, what it stands on last
  const last = (s: string) => (shelf.all.some((p) => p.about.shelf === s && p.about.kind === "stand") ? 1 : 0);
  const shelves = [...new Set(shelf.all.map((p) => p.about.shelf))].sort((a, b) => last(a) - last(b));
  return (
    <div className="vector-plugins" data-vector-plugins={looking ? "shelf" : "added"}>
      {ed.art.on && <StandDials ed={ed} />}
      <h2>
        {looking ? "Find plugins" : "Plugins"}
        {added.length > 0 && <button type="button" className="f-pill" onClick={() => setFinding(!finding)}>{finding ? "Done" : "Find more"}</button>}
      </h2>
      {shelf.loading && <p className="vector-hint">Reading them…</p>}
      {shelf.trouble && <p className="vector-hint is-bad" role="alert">{shelf.trouble}</p>}
      {looking ? shelves.map((s) => (
        <section key={s}>
          <h3>{s}</h3>
          <ul>{shelf.all.filter((p) => p.about.shelf === s).map(row)}</ul>
        </section>
      )) : <ul>{added.map(row)}</ul>}
      {looking && !shelf.loading && (
        <>
          <button type="button" className="f-pill" onClick={() => picker.current?.click()}>Add one from a file…</button>
          <p className="vector-hint">A plugin is a small script that draws. It can't read your files or the network.</p>
        </>
      )}
      <input ref={picker} type="file" accept=".rhai,text/plain" hidden onChange={(e) => { void bring(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

/** what a hand turning a dial asks for: the newest is drawn, the ones it passed on the way are not */
function useNewest() {
  const busy = useRef(false);
  const next = useRef<(() => Promise<void>) | null>(null);
  return useCallback((job: () => Promise<void>) => {
    next.current = job;
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      while (next.current) {
        const j = next.current;
        next.current = null;
        await j();
      }
      busy.current = false;
    })();
  }, []);
}

const artWays = (ed: Editor) => ({ card: ed.card.id, copied: fromClipboard, file: handedFromFile });

function MadeDials({ ed, group, made, open }: { ed: Editor; group: VectorNode; made: VectorMade; open: { dial: string; n: number } | null }) {
  const shelf = useShelf();
  const p = pluginNow(made.by);
  const [held, setHeld] = useState<MadeValues | null>(null);
  const [notes, setNotes] = useState<{ said: string[]; bad?: string }>({ said: [] });
  const newest = useNewest();
  const now = useRef(ed);
  now.current = ed;
  // someone else's turn of a dial, an undo: what is kept is what shows
  useEffect(() => setHeld(null), [made]);
  useEffect(() => () => now.current.preview(null), []);
  const values = useMemo((): MadeValues => (p ? { ...dialValues(p.about, held ?? made.with), ...(made.with.picked ? { picked: made.with.picked } : {}) } : {}), [p, held, made]);
  const picked = made.with.picked as Handed | undefined;

  if (!p)
    return (
      <div className="vector-plugins">
        <h2>Made with a plugin</h2>
        <p className="vector-hint">{shelf.loading ? "Reading the plugins…" : `“${group.name ?? "This"}” was made with ${made.by.replace(/^\w+\./, "")}, which isn't here. Its shapes are all here; its dials come with the plugin.`}</p>
        {!ed.viewer && <button type="button" className="f-pill" onClick={() => ed.write(takeApart(ed.nodes, group.id))}>Take apart</button>}
      </div>
    );

  const run = (next: MadeValues, settled: boolean) =>
    newest(async () => {
      const e = now.current;
      try {
        const got = await drawPlugin(p, group.id, next, e.art, picked);
        // a drawing holds what was set, not what a version of the plugin made of it
        const c = madeChange(e.nodes, group.id, { by: made.by, v: p.about.version, with: next }, got, { at: [group.x, group.y], name: p.about.name });
        setNotes({ said: [...got.notes, ...got.missing.map((m) => `${m}: what it read isn't on this grid`)] });
        if (!settled) return e.preview(c);
        const size = got.w && got.h && (got.w !== e.art.w || got.h !== e.art.h) && e.nodes.every((n) => isSheet(n, e.art) || n.id === group.id || n.in) ? { ...e.art, w: got.w, h: got.h } : null;
        if (size) {
          for (const n of e.nodes) if (isSheet(n, e.art)) c.put.push({ ...n, w: size.w, h: size.h });
          e.setArt(size);
        }
        e.write(c);
        e.preview(null);
      } catch (err) {
        e.preview(null);
        setNotes({ said: [], bad: (err as Error).message });
      }
    });
  const set = (id: string, v: MadeValue | null, settled: boolean) => {
    const next = { ...values };
    if (v === null) delete next[id];
    else next[id] = v;
    setHeld(next);
    run(next, settled);
  };
  const off = ed.viewer || !!group.locked;
  return (
    <div className="vector-plugins" data-vector-made={made.by}>
      <h2><span className="vector-made-name"><PluginMark d={p.about.mark} /> {p.about.name}</span></h2>
      {p.about.looks.length > 0 && !off && (
        <div className="vector-looks" role="group" aria-label="Looks">
          {p.about.looks.map((l) => <button key={l.name} type="button" onClick={() => { const next = { ...values, ...dialValues(p.about, { ...values, ...l.set }) }; setHeld(next); run(next, true); }}>{l.name}</button>)}
        </div>
      )}
      {notes.bad && <p className="vector-hint is-bad" role="alert">{notes.bad}</p>}
      {notes.said.map((s) => <p key={s} className="vector-hint">{s}</p>)}
      <Dials dials={p.about.dials} values={values} off={off} onSet={set} open={open} art={artWays(ed)} />
      {!off && (
        <div className="vector-acts">
          {(readsOf(values).cards.length > 0 || readsOf(values).tables.length > 0) && <button type="button" className="f-pill" data-tip="Draws it again from what is on the grid now" onClick={() => run(values, true)}>Read again</button>}
          <button type="button" className="f-pill" data-tip="Plain shapes from here on: the dials go" onClick={() => ed.write(takeApart(ed.nodes, group.id))}>Take apart</button>
          {picked && <button type="button" className="f-pill" data-tip="The shapes as they were before" onClick={() => {
            const names = new Map(picked.nodes.map((n) => [n.id, shapeId()]));
            const put = picked.nodes.map((n) => ({ ...n, id: names.get(n.id)!, in: n.in ? names.get(n.in) : group.in, ...(n.in ? {} : { x: n.x + group.x, y: n.y + group.y, at: group.at }) }));
            const c = madeChange(ed.nodes, shapeId(), made, { nodes: [], notes: [] }, { at: [0, 0], name: "", over: [group.id] });
            if (ed.write({ put, drop: c.drop })) ed.pick(put.filter((n) => n.in === group.in).map((n) => n.id));
          }}>Put back</button>}
        </div>
      )}
    </div>
  );
}

function StandDials({ ed }: { ed: Editor }) {
  const on = ed.art.on!;
  useShelf();
  const p = pluginNow(on.by);
  const [held, setHeld] = useState<MadeValues | null>(null);
  useEffect(() => setHeld(null), [on]);
  if (!p) return null;
  const values = dialValues(p.about, held ?? on.with);
  const put = (next: MadeValues) => ed.setArt({ ...ed.art, on: { by: on.by, v: p.about.version, with: next, ...(on.shown ? { shown: true } : {}) } });
  return (
    <section className="vector-stand-dials" data-vector-on={on.by}>
      <h2>
        <span className="vector-made-name"><PluginMark d={p.about.mark} /> {p.about.name}</span>
        {!ed.viewer && <button type="button" className="icon-btn" aria-label={`Take it off the ${p.about.name.toLowerCase()}`} data-tip="Back to the flat drawing" onClick={() => ed.setArt({ ...ed.art, on: undefined })}>×</button>}
      </h2>
      {!ed.viewer && (
        <label className="vector-dial is-line">
          <span className="vector-dial-name">Show it so on the grid</span>
          <input type="checkbox" role="switch" className="vector-switch" checked={!!on.shown} onChange={(e) => ed.setArt({ ...ed.art, on: { ...on, shown: e.target.checked || undefined } })} />
        </label>
      )}
      {p.about.looks.length > 0 && !ed.viewer && <div className="vector-looks" role="group" aria-label="Looks">{p.about.looks.map((l) => <button key={l.name} type="button" onClick={() => put(dialValues(p.about, { ...values, ...l.set }))}>{l.name}</button>)}</div>}
      <Dials dials={p.about.dials} values={values} off={ed.viewer} art={artWays(ed)} onSet={(id, v, settled) => {
        const next = { ...values };
        if (v === null) delete next[id];
        else next[id] = v;
        setHeld(next);
        if (settled) put(next);
      }} />
    </section>
  );
}
