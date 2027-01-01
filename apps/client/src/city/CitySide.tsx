/** Beside a city, full screen: who lives there, what they remember, the customs they keep, and what they trade. */
import { useMemo, useState } from "react";
import { isHigher, CITY_BUILDINGS, CITY_WAY_WORDS, cityAge, cityFriends, cityGoods, hobbyOf, standingOf, underWay, TOWN_WORTH, type TownWorthOf, projectOf, type City, type CityBuilding, type CityMemoryKind } from "@foundation/protocol";
import { agoWords } from "../components/SectionAgents";
import { reachOfTown, type WayOut } from "./cities";

export const list = (l: string[]) => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const MEMORY: Record<CityMemoryKind, string> = { work: "Work", made: "Made", friend: "Friends", thought: "Thought" };

export function CitySide({ city, name, ways, actions, onGo, picked, onPick, whereabouts }: { city: City; name: string; ways: readonly WayOut[]; actions?: React.ReactNode; onGo: (b: CityBuilding) => void; picked?: string | null; onPick?: (citizen: string | null) => void; whereabouts?: (citizen: string) => string }) {
  const [mine, setMine] = useState<string | null>(null);
  // whose it is, here or as the town's own view picks them
  const of = onPick ? (picked ?? null) : mine;
  const setOf = onPick ?? setMine;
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
          {city.head.work ? "Founded" : `${cityAge(city)}, founded`} by {city.head.by.name} {agoWords(city.head.at)}
        </p>
        {city.head.story && <p>{city.head.story}</p>}
      </header>
      {actions}
      {city.head.work && <Growth city={city} ways={ways.length} onGo={onGo} />}
      <section>
        <h3>Citizens</h3>
        {!city.citizens.length && <p className="city-dim">Nobody lives here yet.</p>}
        {city.citizens.map((c) => {
          const home = city.buildings.find((b) => b.id === c.home);
          const work = city.buildings.find((b) => b.id === c.work);
          const pals = friends.filter((f) => f.a === c.id || f.b === c.id).map((f) => who(f.a === c.id ? f.b : f.a));
          const made = city.buildings.filter((b) => b.by.citizen === c.id).length;
          return (
            <button key={c.id} type="button" className={`city-citizen${of === c.id ? " is-on" : ""}`} aria-pressed={of === c.id} onClick={() => setOf(of === c.id ? null : c.id)}>
              <i aria-hidden />
              <span>
                <b>{c.name}</b>
                {c.calling && <em>{c.calling}</em>}
                {whereabouts && <span className="city-now">{whereabouts(c.id)}</span>}
                <small>
                  {[made ? `raised ${count(made, "building")}` : "", home ? `lives at ${home.name}` : "", work ? `works at ${work.name}${city.head.work && projectOf(city, work.id) ? ` on ${projectOf(city, work.id)}` : ""}` : "", city.head.work && home ? `at home, ${hobbyOf(c)}` : "", pals.length ? `friends with ${list(pals)}` : "", c.claimed ? "connected agent" : ""].filter(Boolean).join(" · ")}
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

const WORTH: Record<TownWorthOf, [one: string, many: string]> = {
  citizens: ["citizen", "citizens"],
  made: ["thing made", "things made"],
  projects: ["project taken up", "projects taken up"],
  customs: ["custom kept", "customs kept"],
  ways: ["way in", "ways in"],
  founded: ["town founded from here", "towns founded from here"],
};
/** what a town has come to, by what happened in it, and what it is building */
function Growth({ city, ways, onGo }: { city: City; ways: number; onGo: (b: CityBuilding) => void }) {
  const s = standingOf(city, reachOfTown(city, ways));
  const now = Date.now();
  const rising = city.buildings.filter((b) => underWay(b, now) !== null);
  const has = (Object.keys(WORTH) as TownWorthOf[]).filter((k) => s.has[k] > 0);
  return (
    <section data-city-growth={s.name}>
      <h3>{s.name}</h3>
      <p className="city-dim">
        {s.next ? `Worth ${s.worth}; ${s.next.lacks} more makes it a ${s.next.name.toLowerCase()}.` : `Worth ${s.worth}, and as large as it will be.`}
      </p>
      <ul className="city-worth">
        {has.map((k) => (
          <li key={k}>
            <span>{count(s.has[k], ...WORTH[k])}</span>
            <small>{s.has[k] * TOWN_WORTH[k]}</small>
          </li>
        ))}
      </ul>
      {rising.map((b) => (
        <button key={b.id} type="button" className="city-place" onClick={() => onGo(b)}>
          <span>{b.name}</span>
          <small>{!b.raise?.was ? "being built" : b.form && isHigher(b.raise.was, b.form) ? "being built higher" : "being built again"}, {Math.round(underWay(b, now)! * 100)}%</small>
        </button>
      ))}
    </section>
  );
}

/** what the pointer is over, by name, beside it */
export const HoverName = ({ b, x, y, says }: { b: CityBuilding; x: number; y: number; says?: string }) => (
  <span className="city-hover" style={{ transform: `translate(${x}px, ${y}px)` }}>
    {b.name}
    {says && <small>{says}</small>}
  </span>
);
