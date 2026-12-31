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
  cityGoods,
  cityWorks,
  inPolygon,
  isSessionTown,
  partAt,
  standingOf, TOWN_WORKS,
  uid,
  type City,
  type CityBuilding,
  type CityWay,
  type CodeSession,
  type Pt,
} from "@foundation/protocol";
import { agoWords } from "../components/SectionAgents";
import { useFullscreenCard } from "../components/Fullscreen";
import { api } from "../lib/api";
import { toggleFullscreen } from "../lib/cardUse";
import { usePosted } from "../lib/posted";
import { getState, type PanelMeta } from "../state/store";
import { toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { CitySide, count, HoverName, list } from "./CitySide";
import { reachOfTown, useCity, useWays, type WayOut } from "./cities";
import { CityPlate, type Look, type PlateHandle } from "./CityPlate";
import { lens } from "./draw";
import type { Standing } from "./scene3d";
import { stillMotion } from "./life";
import { planCity } from "./plan";
import { TownPlate } from "./town/TownPlate";
import { holdShots } from "./town/shot";
import { TownWithin } from "./town/TownView";
import { goInto, townWords, useSessionTown } from "./sessions";
import { readCodeSession } from "../shell/CodeSessionRead";

import "./city.css";


export function CityBody({ panel }: { panel: PanelMeta }) {
  const { city, off, error, found, show } = useSessionTown(useCity(panel.id));
  const ways = useWays(panel.id);
  const full = useFullscreenCard() === panel.id;
  const viewer = useUi().role === "viewer";
  // the grid is covered while a city is full screen: its towns wait to be drawn
  useEffect(() => (full ? holdShots() : undefined), [full]);
  if (!city) return <div className="city-none">No city stands on this card.</div>;
  // a city with a kind of work is a town (town/): the same card and the same day, drawn close enough to see who is in it
  const Within = city.head.work ? TownWithin : CityWithin;
  if (isSessionTown(city) && !found)
    return (
      <div className="city-none city-sessions-off">
        <p>{off ? "A town of the coding sessions on your computer: each project a building, each session someone at work in it. Only you see yours." : error ?? "Looking for your sessions…"}</p>
        {off && (
          <button
            type="button"
            className="f-pill is-primary"
            onClick={() => void (off === "server" ? api("/api/local/connect", { method: "POST", json: {} }) : Promise.resolve()).then(() => show(true), (e: Error) => toast(e.message, "bad"))}
          >
            {off === "server" ? "Connect this computer" : "Show my sessions"}
          </button>
        )}
      </div>
    );
  return full ? (
    <Within city={city} name={panel.name} ways={ways} actions={viewer || isSessionTown(city) ? undefined : <CityActions card={panel.id} city={city} ways={ways} />} />
  ) : (
    <CityFace
      city={city}
      name={panel.name}
      ways={ways}
      onEnter={() => void toggleFullscreen(panel.id)}
      onSession={isSessionTown(city) ? readCodeSession : undefined}
      onBuilding={(id) => {
        goInto(panel.id, id);
        void toggleFullscreen(panel.id);
      }}
    />
  );
}

/** the card: the picture, its name as a map has it, and the way in */
export function CityFace({ city, name, ways, onEnter, onSession, onBuilding }: { city: City; name: string; ways: readonly WayOut[]; onEnter?: () => void; onSession?: (s: CodeSession) => void; onBuilding?: (id: string) => void }) {
  const kinds = useMemo(() => ways.map((w) => w.way), [ways]);
  const goods = cityGoods(city);
  const words = (
      <>
        <div className="city-title">
          <b>{name}</b>
          <span>
            {isSessionTown(city) ? townWords(city) : <>{city.head.work ? `${standingOf(city, reachOfTown(city, ways.length)).name}${city.head.work === "capital" ? "" : ` of ${TOWN_WORKS[city.head.work].label.toLowerCase()}`}` : cityAge(city)}
            {city.citizens.length > 0 && ` · ${count(city.citizens.length, "citizen")}`}
            {goods.makes.length > 0 && ` · makes ${list(goods.makes)}`}</>}
          </span>
        </div>
        {cityWorks(city) === 0 && <p className="city-open">Open ground. {city.citizens.length ? "Its citizens build on their first day." : "Go in and settle an agent from this grid’s council."}</p>}
        {onEnter && (
          <button type="button" className="f-pill city-enter" onClick={onEnter}>
            Go in
          </button>
        )}
      </>
  );
  return (
    <div className="city-face">
      {city.head.work ? (
        <TownPlate city={city} onSession={onSession} onBuilding={onBuilding}>{words}</TownPlate>
      ) : (
        <CityPlate city={city} ways={kinds} open>
          {words}
        </CityPlate>
      )}
    </div>
  );
}

/** as close as it goes: pixels to a metre */
const NEAREST = 6;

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
          <HoverName {...hover} />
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
            {[...new Set(answer?.plan.rests.map((r) => r.why))].map((why) => {
              const who = answer!.plan.rests.filter((r) => r.why === why).map((r) => r.name);
              return ` ${list(who)} ${who.length > 1 ? "rest" : "rests"}: ${why}.`;
            })}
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
