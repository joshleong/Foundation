/**
 * A city card (docs/cities.md): the city from above on the grid, and, full screen, somewhere to move about in: closer
 * from above, down into it in 3D (scene3d.ts, fetched when a person goes in), back through how it was built, and
 * beside it who lives there, what they remember, the customs they keep and what they trade.
 *
 * Two presses here do something: Settle puts one of this grid's council agents in the city, and Start the day starts
 * one run for each citizen who has a seat, on that seat's own model. The button says how many before it is pressed.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildingHeight,
  CITY_BUILDINGS,
  CITY_H,
  CITY_W,
  CITY_WAY_NEEDS,
  CITY_WAY_WORDS,
  CITY_WAYS,
  cityAge,
  cityAt,
  cityFriends,
  cityGoods,
  cityWorks,
  inPolygon,
  partAt,
  uid,
  type City,
  type CityBuilding,
  type CityMemoryKind,
  type CityWay,
  type Pt,
} from "@foundation/protocol";
import { agoWords } from "../components/SectionAgents";
import { useFullscreenCard } from "../components/Fullscreen";
import { api } from "../lib/api";
import { fullscreenCard, toggleFullscreen } from "../lib/cardUse";
import { usePosted } from "../lib/posted";
import { useStoreSlice } from "../state/slices";
import { getObject, getState, hostOf, isTucked, requestSnap, setActiveObject, type PanelMeta } from "../state/store";
import { toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { useCity, useWays, type WayOut } from "./cities";
import { CityPlate, type Look, type PlateHandle } from "./CityPlate";
import { lens } from "./draw";
import type { Standing } from "./scene3d";
import { stillMotion } from "./life";
import { planCity } from "./plan";
import "./city.css";

const list = (l: string[]) => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function CityBody({ panel }: { panel: PanelMeta }) {
  const city = useCity(panel.id);
  const ways = useWays(panel.id);
  const full = useFullscreenCard() === panel.id;
  const viewer = useUi().role === "viewer";
  if (!city) return <div className="city-none">No city stands on this card.</div>;
  return full ? (
    <CityWithin city={city} name={panel.name} ways={ways} actions={viewer ? undefined : <CityActions card={panel.id} city={city} ways={ways} />} />
  ) : (
    <CityFace city={city} name={panel.name} ways={ways} onEnter={() => void toggleFullscreen(panel.id)} />
  );
}

/** the card: the picture, its name as a map has it, and the way in */
export function CityFace({ city, name, ways, onEnter }: { city: City; name: string; ways: readonly WayOut[]; onEnter?: () => void }) {
  const kinds = useMemo(() => ways.map((w) => w.way), [ways]);
  const goods = cityGoods(city);
  return (
    <div className="city-face">
      <CityPlate city={city} ways={kinds} open>
        <div className="city-title">
          <b>{name}</b>
          <span>
            {cityAge(city)}
            {city.citizens.length > 0 && ` · ${count(city.citizens.length, "citizen")}`}
            {goods.makes.length > 0 && ` · makes ${list(goods.makes)}`}
          </span>
        </div>
        {cityWorks(city) === 0 && <p className="city-open">Open ground. {city.citizens.length ? "Its citizens build on their first day." : "Go in and settle an agent from this grid’s council."}</p>}
        {onEnter && (
          <button type="button" className="f-pill city-enter" onClick={onEnter}>
            Go in
          </button>
        )}
      </CityPlate>
    </div>
  );
}

/** as close as it goes: pixels to a metre */
const NEAREST = 6;
const MEMORY: Record<CityMemoryKind, string> = { work: "Work", made: "Made", friend: "Friends", thought: "Thought" };

/** the landmark under a point: its roof as it is drawn, leaning from the middle of the view, or its foot */
function landmarkAt(city: City, p: Pt, v: Look): CityBuilding | null {
  const l = lens({ cx: v.cx, cy: v.cy, k: 1, w: 0, h: 0 });
  const at: Pt = [p[0] - v.cx, p[1] - v.cy];
  let best: CityBuilding | null = null;
  for (const b of city.buildings)
    if (b.parts.some((q) => {
      const foot = partAt(b, q).foot;
      return inPolygon(p, foot) || inPolygon(at, foot.map((c): Pt => [l.x(c, q.z + q.h), l.y(c, q.z + q.h)]));
    }) && (!best || buildingHeight(b) > buildingHeight(best))) best = b;
  return best;
}

/** full screen */
export function CityWithin({ city: whole, name, ways, actions, startIn = false }: { city: City; name: string; ways: readonly WayOut[]; actions?: React.ReactNode; startIn?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const plate = useRef<PlateHandle>(null);
  const [fit, setFit] = useState(1);
  const [look, setLook] = useState<Look | null>(null);
  const [inside, setInside] = useState(startIn);
  const [picked, setPicked] = useState<string | null>(null);
  const [hover, setHover] = useState<{ b: CityBuilding; x: number; y: number } | null>(null);
  const [until, setUntil] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const kinds = useMemo(() => ways.map((w) => w.way), [ways]);

  // every moment something was made: the scrubber's stops
  const stops = useMemo(() => [...new Set([whole.head.at, ...[...whole.lands, ...whole.streets, ...whole.districts, ...whole.buildings].map((x) => x.at)])].sort((a, b) => a - b), [whole]);
  const city = useMemo(() => (until === null || until >= stops.length - 1 ? whole : cityAt(whole, stops[until])), [whole, until, stops]);

  const within = useCallback((v: Look, min: number): Look => {
    const el = host.current;
    const k = Math.max(min, Math.min(NEAREST, v.k));
    const hw = el ? Math.min(CITY_W / 2, el.clientWidth / 2 / k) : CITY_W / 2;
    const hh = el ? Math.min(CITY_H / 2, el.clientHeight / 2 / k) : CITY_H / 2;
    return { k, cx: Math.max(hw, Math.min(CITY_W - hw, v.cx)), cy: Math.max(hh, Math.min(CITY_H - hh, v.cy)) };
  }, []);

  useEffect(() => {
    const el = host.current!;
    const size = () => {
      const f = Math.max(el.clientWidth / CITY_W, el.clientHeight / CITY_H);
      if (!f) return;
      setFit(f);
      setLook((v) => within(v ?? { cx: CITY_W / 2, cy: CITY_H / 2, k: f }, f));
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, [within]);

  // the wheel comes closer to what is under the pointer
  const lookNow = useRef(look);
  lookNow.current = look;
  useEffect(() => {
    const el = host.current!;
    const wheel = (e: WheelEvent) => {
      if (inside || !(e.target as Element).closest(".city-plate")) return;
      e.preventDefault();
      e.stopPropagation();
      const v = lookNow.current;
      const p = plate.current?.ground(e.clientX, e.clientY);
      if (!v || !p) return;
      const k = Math.max(fit, Math.min(NEAREST, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))));
      const f = v.k / k;
      setHover(null);
      setLook(within({ k, cx: p[0] + (v.cx - p[0]) * f, cy: p[1] + (v.cy - p[1]) * f }, fit));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [inside, fit, within]);

  const drag = useRef<{ x: number; y: number; v: Look; moved: boolean } | null>(null);
  const near = (x: number, y: number) => {
    const p = plate.current?.ground(x, y);
    return p && look ? landmarkAt(city, p, look) : null;
  };
  const visit = useRef<((b: CityBuilding) => void) | null>(null);
  const goTo = (b: CityBuilding) => {
    setPicked(b.id);
    if (inside) visit.current?.(b);
    else setLook((v) => within({ cx: b.pos[0], cy: b.pos[1], k: Math.max(v?.k ?? 0, fit * 2.6) }, fit));
  };

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      const n = (until ?? 0) + Math.max(1, Math.round(stops.length / 40));
      if (n >= stops.length - 1) {
        setUntil(null);
        setPlaying(false);
      } else setUntil(n);
    }, 340);
    return () => clearTimeout(t);
  }, [playing, until, stops.length]);

  const mark = whole.buildings.find((b) => b.id === picked);
  const step = until ?? stops.length - 1;
  return (
    <div className="city-within">
      <div
        ref={host}
        className={`city-stage${inside ? " is-inside" : ""}`}
        onPointerDown={(e) => {
          if (inside || !look || e.button !== 0 || (e.target as Element).closest("button, input, .city-mark")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, v: look, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return void (inside || setHover(near(e.clientX, e.clientY) ? { b: near(e.clientX, e.clientY)!, x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY } : null));
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
          d.moved = true;
          setHover(null);
          setLook(within({ ...d.v, cx: d.v.cx - (e.clientX - d.x) / d.v.k, cy: d.v.cy - (e.clientY - d.y) / d.v.k }, fit));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.moved) setPicked(near(e.clientX, e.clientY)?.id ?? null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {look && <CityPlate ref={plate} city={city} ways={kinds} view={look} names={!inside} />}
        {inside && look && <CityInside city={city} from={look} onVisit={visit} onPick={(b) => goTo(b)} />}
        {hover && !inside && hover.b.id !== picked && (
          <span className="city-hover" style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }}>
            {hover.b.name}
          </span>
        )}
        <div className="city-bar" role="group" aria-label="How to look at it">
          <button type="button" className={inside ? "" : "is-on"} aria-pressed={!inside} onClick={() => setInside(false)}>
            From above
          </button>
          <button type="button" className={inside ? "is-on" : ""} aria-pressed={inside} data-city-inside onClick={() => setInside(true)}>
            In the city
          </button>
        </div>
        {mark && (
          <article className="city-mark" data-city-mark={mark.id}>
            <header>
              <b>{mark.name}</b>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setPicked(null)}>
                ✕
              </button>
            </header>
            <p className="city-dim">
              {CITY_BUILDINGS[mark.kind].label}, {Math.round(buildingHeight(mark))} m high. Raised by {mark.by.name}, {agoWords(mark.at)}.
            </p>
            {mark.why && <p>{mark.why}</p>}
            {whole.citizens.some((c) => c.home === mark.id) && <p className="city-dim">Home to {list(whole.citizens.filter((c) => c.home === mark.id).map((c) => c.name))}.</p>}
          </article>
        )}
        {stops.length > 2 && (
          <div className="city-time">
            <button
              type="button"
              className="icon-btn"
              aria-label={playing ? "Pause" : "Watch it being built"}
              data-tip={playing ? "Pause" : "Watch it being built"}
              onClick={() => {
                if (!playing && step >= stops.length - 1) setUntil(0);
                setPlaying(!playing);
              }}
            >
              {playing ? "❚❚" : "▶"}
            </button>
            <input type="range" min={0} max={stops.length - 1} value={step} aria-label="The city as it stood" onChange={(e) => { setPlaying(false); const n = Number(e.target.value); setUntil(n >= stops.length - 1 ? null : n); }} />
            <span>{until === null ? "Now" : new Date(stops[step]).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
          </div>
        )}
      </div>
      <CitySide city={city} name={name} ways={ways} actions={actions} onGo={goTo} />
    </div>
  );
}

/** down in it: the 3D view, fetched the first time and thrown away on the way out */
function CityInside({ city, from, onVisit, onPick }: { city: City; from: Look; onVisit: React.RefObject<((b: CityBuilding) => void) | null>; onPick: (b: CityBuilding) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"coming" | "here" | string>("coming");
  const start = useRef(from);
  useEffect(() => {
    let gone = false;
    let here: Standing | null = null;
    let watch: MutationObserver | null = null;
    let ro: ResizeObserver | null = null;
    void import("./scene3d")
      .then((s) => {
        const el = host.current;
        if (gone || !el) return;
        const light = () => (el.closest(".f-day") ? "day" : document.documentElement.classList.contains("is-night") ? "night" : "day");
        const scene = (here = s.standIn(el, city, planCity(city), light(), start.current, stillMotion()));
        scene.onFrame((at) => {
          names.current?.querySelectorAll<HTMLElement>("[data-mark]").forEach((tag) => {
            const b = city.buildings.find((x) => x.id === tag.dataset.mark)!;
            const q = at(b.pos, buildingHeight(b) + 5);
            const shown = q && q.far < 1500;
            tag.style.visibility = shown ? "" : "hidden";
            if (shown) tag.style.transform = `translate(${q.x}px, ${q.y}px)`;
          });
        });
        onVisit.current = (b) => scene.visit(b.pos, buildingHeight(b));
        watch = new MutationObserver(() => scene.setLight(light()));
        watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
        ro = new ResizeObserver(() => scene.resize());
        ro.observe(el);
        setState("here");
      })
      .catch((e: Error) => gone || setState(e.message));
    return () => {
      gone = true;
      onVisit.current = null;
      watch?.disconnect();
      ro?.disconnect();
      here?.dispose();
    };
  }, [city, onVisit]);
  return (
    <div ref={host} className={`city-3d${state === "here" ? " is-here" : ""}`} data-city-3d={state === "here" ? "here" : "coming"}>
      <div ref={names} className="city-names">
        {city.buildings.map((b) => (
          <button key={b.id} type="button" data-mark={b.id} onClick={() => onPick(b)}>
            <span>{b.name}</span>
          </button>
        ))}
      </div>
      {state !== "coming" && state !== "here" && <p className="city-open">This window can’t draw the city in 3D: {state}</p>}
    </div>
  );
}

/** A memory can outlive its card, or the card can move off the current Grid level. */
function memoryTarget(id: string) {
  const card = getObject(id);
  if (!card || !getState().sections[card.sectionId] || isTucked(card)) return null;
  const host = hostOf(card.sectionId);
  return host && host.id !== id ? null : card;
}

function MemoryCard({ city, id }: { city: string; id: string }) {
  const name = useStoreSlice(() => memoryTarget(id)?.name ?? null);
  if (name === null) return null;
  const show = async () => {
    const board = activeBoard();
    if (!board || fullscreenCard() !== city || !memoryTarget(id)) return;
    await toggleFullscreen(city);
    if (activeBoard() !== board || fullscreenCard() || !memoryTarget(id)) return;
    setActiveObject(id);
    requestSnap({ kind: "object", id });
  };
  return (
    <button type="button" className="city-link" aria-label={name ? `Show on Grid, ${name}` : "Show on Grid"} onClick={show}>
      Show on Grid
    </button>
  );
}

function CitySide({ city, name, ways, actions, onGo }: { city: City; name: string; ways: readonly WayOut[]; actions?: React.ReactNode; onGo: (b: CityBuilding) => void }) {
  const [of, setOf] = useState<string | null>(null);
  const names = useMemo(() => new Map(city.citizens.map((c) => [c.id, c.name])), [city.citizens]);
  const who = (id: string) => names.get(id) ?? "someone who left";
  const friends = useMemo(() => cityFriends(city), [city]);
  const goods = cityGoods(city);
  const short = goods.needs.filter((g) => !goods.makes.includes(g));
  // two ways to one city carry the one trade
  const towards = [...new Set(ways.map((w) => w.to))].map((to) => ({ w: ways.find((w) => w.to === to)!, by: ways.filter((w) => w.to === to).map((w) => w.way) }));
  const memories = (of ? city.memories.filter((m) => m.of === of || m.with?.includes(of)) : city.memories).slice(-60).reverse();
  return (
    <aside className="city-side" aria-label={`About ${name}`}>
      <header>
        <h2>{name}</h2>
        <p className="city-dim">
          {cityAge(city)}, founded by {city.head.by.name} {agoWords(city.head.at)}
        </p>
        {city.head.story && <p>{city.head.story}</p>}
      </header>
      {actions}
      <section>
        <h3>Citizens</h3>
        {!city.citizens.length && <p className="city-dim">Nobody lives here yet.</p>}
        {city.citizens.map((c) => {
          const home = city.buildings.find((b) => b.id === c.home);
          const pals = friends.filter((f) => f.a === c.id || f.b === c.id).map((f) => who(f.a === c.id ? f.b : f.a));
          const made = city.buildings.filter((b) => b.by.citizen === c.id).length;
          return (
            <button key={c.id} type="button" className={`city-citizen${of === c.id ? " is-on" : ""}`} aria-pressed={of === c.id} onClick={() => setOf(of === c.id ? null : c.id)}>
              <i aria-hidden />
              <span>
                <b>{c.name}</b>
                {c.calling && <em>{c.calling}</em>}
                <small>
                  {[made ? `raised ${count(made, "building")}` : "", home ? `lives at ${home.name}` : "", pals.length ? `friends with ${list(pals)}` : "", c.claimed ? "connected agent" : ""].filter(Boolean).join(" · ")}
                </small>
              </span>
            </button>
          );
        })}
      </section>
      {city.customs.length > 0 && (
        <section>
          <h3>Customs</h3>
          {city.customs.map((u) => (
            <div key={u.id} className="city-custom">
              <b>{u.name}</b>
              <p>{u.text}</p>
              <small>{u.keptBy.length > 1 ? `Kept by ${list(u.keptBy.map(who))}` : `Proposed by ${u.by.name}`}</small>
            </div>
          ))}
        </section>
      )}
      <section>
        <h3>{of ? `What ${who(of)} remembers` : "Memories"}</h3>
        {!memories.length && <p className="city-dim">Nothing kept yet.</p>}
        {memories.map((m) => {
          const place = city.buildings.find((b) => b.id === m.place);
          return (
            <div key={m.id} className="city-memory" data-kind={m.kind}>
              <small>
                {MEMORY[m.kind]} · {who(m.of)}
                {m.with?.length ? ` with ${list(m.with.map(who))}` : ""} · {agoWords(m.at)}
              </small>
              <p>{m.text}</p>
              {m.card && <MemoryCard city={city.id} id={m.card} />}
              {place && (
                <button type="button" className="city-link" onClick={() => onGo(place)}>
                  {place.name}
                </button>
              )}
            </div>
          );
        })}
      </section>
      <section>
        <h3>Trade</h3>
        <p className="city-dim">
          {goods.makes.length ? `Makes ${list(goods.makes)}.` : "Makes nothing to send yet."} {short.length ? `Needs ${list(short)}.` : ""}
        </p>
        {towards.map(({ w, by }) => (
          <div key={w.to} className="city-way">
            <b>{w.name}</b>
            <small>
              {list(by.map((x, i) => (i ? CITY_WAY_WORDS[x].toLowerCase() : CITY_WAY_WORDS[x])))}
              {w.sends.length ? ` · sends ${list(w.sends)}` : ""}
              {w.receives.length ? ` · receives ${list(w.receives)}` : ""}
              {!w.sends.length && !w.receives.length ? " · nothing either needs yet" : ""}
            </small>
          </div>
        ))}
      </section>
      {city.buildings.length > 0 && (
        <section>
          <h3>Landmarks</h3>
          {city.buildings.map((b) => (
            <button key={b.id} type="button" className="city-place" onClick={() => onGo(b)}>
              <span>{b.name}</span>
              <small>{CITY_BUILDINGS[b.kind].label}</small>
            </button>
          ))}
        </section>
      )}
    </aside>
  );
}

// ---------- what a person can do ----------

interface Day {
  id: string;
  byName: string;
  ask: string;
  ended?: number;
  turns: Array<{ citizen: string; name: string; state: "working" | "done" | "failed" | "stopped" }>;
}
const TURN: Record<Day["turns"][number]["state"], string> = { working: "is out working", done: "is home", failed: "ran into trouble", stopped: "was called back" };
interface DayAnswer {
  day: Day | null;
  plan: { goes: Array<{ name: string }>; rests: Array<{ name: string; why: string }> };
}

function CityActions({ card, city, ways }: { card: string; city: City; ways: readonly WayOut[] }) {
  const board = activeBoard()?.boardId ?? "company";
  const at = `/api/boards/${encodeURIComponent(board)}`;
  const posted = usePosted();
  const [answer, setAnswer] = useState<DayAnswer | null>(null);
  const [ask, setAsk] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(uid("day"));
  const refresh = useCallback(() => api<DayAnswer>(`${at}/cities/${card}/day`).then(setAnswer, () => {}), [at, card]);
  const running = Boolean(answer?.day && !answer.day.ended);
  useEffect(() => void refresh(), [refresh, city.citizens.length]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void refresh(), 2500);
    return () => clearInterval(t);
  }, [running, refresh]);

  const run = async (what: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await what();
      await refresh();
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };
  const tool = (name: string, json: Record<string, unknown>) => run(() => api(`${at}/tools/${name}`, { method: "POST", json: { ...json, request_id: uid("ct") } }));

  const lives = new Set(city.citizens.map((c) => c.id));
  const seats = Object.values(posted).flat().filter((s) => !lives.has(s.id ?? s.key));
  const others = Object.values(getState().panels).filter((p) => p.panel === "city" && p.id !== card);
  const goes = answer?.plan.goes ?? [];
  return (
    <section className="city-do">
      <h3>A day in the city</h3>
      {running ? (
        <>
          {answer!.day!.turns.map((t) => (
            <p key={t.citizen} className="city-turn" data-state={t.state}>
              <i aria-hidden /> {t.name} <small>{TURN[t.state]}</small>
            </p>
          ))}
          <button type="button" className="f-pill" disabled={busy} onClick={() => void run(() => api(`${at}/cities/${card}/day/stop`, { method: "POST" }))}>
            Stop the day
          </button>
        </>
      ) : (
        <>
          <textarea className="f-input" rows={2} maxLength={600} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="What should they do? Leave it empty and they decide." aria-label="What the day is for" />
          <button
            type="button"
            className="f-pill is-primary"
            disabled={busy || !goes.length}
            data-city-day
            onClick={() =>
              void run(async () => {
                await api(`${at}/cities/${card}/day`, { method: "POST", json: { ask, request_id: request.current } });
                request.current = uid("day");
                setAsk("");
              })
            }
          >
            Start the day
          </button>
          <small className="city-dim">
            {goes.length ? `Starts ${count(goes.length, "agent run")}: ${list(goes.map((g) => g.name))}, each on its own model.` : "Nobody here can work yet. Settle an agent that sits on a council of this grid."}
            {answer?.plan.rests.map((r) => ` ${r.name} rests: ${r.why}.`)}
          </small>
          {answer?.day?.ended && (
            <small className="city-dim">
              Last day, {agoWords(answer.day.ended)}: {list(answer.day.turns.map((t) => `${t.name} ${TURN[t.state]}`))}.
            </small>
          )}
        </>
      )}
      {seats.length > 0 && (
        <div className="city-row">
          {seats.slice(0, 8).map((s) => (
            <button key={s.id ?? s.key} type="button" className="f-pill" disabled={busy} onClick={() => void tool("settle_in_city", { card, seat: s.id ?? s.key })}>
              Settle {s.alias ?? s.name}
            </button>
          ))}
        </div>
      )}
      {others.length > 0 && <WayMaker others={others} city={city} ways={ways} busy={busy} onMake={(to, way) => void tool("link_cities", { from: card, to, way })} />}
    </section>
  );
}

function WayMaker({ others, city, ways, busy, onMake }: { others: PanelMeta[]; city: City; ways: readonly WayOut[]; busy: boolean; onMake: (to: string, way: CityWay) => void }) {
  const [to, setTo] = useState(others[0].id);
  const [way, setWay] = useState<CityWay>("highway");
  const had = ways.some((w) => w.to === to && w.way === way);
  const need = CITY_WAY_NEEDS[way];
  const lacks = need && !city.buildings.some((b) => b.kind === need);
  return (
    <div className="city-row">
      <select className="f-input" value={way} onChange={(e) => setWay(e.target.value as CityWay)} aria-label="Kind of way">
        {CITY_WAYS.map((w) => (
          <option key={w} value={w}>
            {CITY_WAY_WORDS[w]}
          </option>
        ))}
      </select>
      <select className="f-input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To which city">
        {others.map((o) => (
          <option key={o.id} value={o.id}>
            to {o.name}
          </option>
        ))}
      </select>
      <button type="button" className="f-pill" disabled={busy || had || Boolean(lacks)} data-tip={lacks ? `Needs ${CITY_BUILDINGS[need!].label.toLowerCase()} here first` : undefined} onClick={() => onMake(to, way)}>
        {had ? "Built" : "Build it"}
      </button>
    </div>
  );
}
