/**
 * #/design: a city card (city/CityView.tsx). The three model cities (cityModel.ts) as they stand on a grid, open ground
 * before anyone builds, and full screen. Specimens only: nothing here is on a board or is sent.
 */
import { cityTrade, type City } from "@foundation/protocol";
import type { WayOut } from "../city/cities";
import { CityFace, CityWithin } from "../city/CityView";
import { MODEL_CITIES, MODEL_WAYS, modelCity } from "./cityModel";

const cities = MODEL_CITIES.map((m, i) => modelCity(m, `model-${i}`));
const open: City = { ...cities[0], id: "model-open", citizens: [], lands: [], streets: [], districts: [], buildings: [], memories: [], customs: [] };
const waysFrom = (i: number): WayOut[] =>
  MODEL_WAYS.flatMap((w, n) => {
    const to = w.from === i ? w.to : w.to === i ? w.from : null;
    return to === null ? [] : [{ link: `w${n}`, to: cities[to].id, name: MODEL_CITIES[to].name, way: w.way, sends: cityTrade(cities[i], cities[to]), receives: cityTrade(cities[to], cities[i]) }];
  });

function Card({ city, name, ways, w, h }: { city: City; name: string; ways: WayOut[]; w: number; h: number }) {
  return (
    <div style={{ width: w, height: h, borderRadius: "var(--radius-card)", overflow: "hidden", boxShadow: "0 0 0 1px var(--color-line)" }} data-design-city={name}>
      <CityFace city={city} name={name} ways={ways} />
    </div>
  );
}

export function CityDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-6)" }}>
      {cities.map((c, i) => (
        <Card key={c.id} city={c} name={MODEL_CITIES[i].name} ways={waysFrom(i)} w={i ? 520 : 880} h={i ? 325 : 550} />
      ))}
      <Card city={open} name="Newfield" ways={[]} w={320} h={200} />
      <div style={{ position: "relative", width: 1100, height: 680, overflow: "hidden", boxShadow: "0 0 0 1px var(--color-line)" }} data-design-city-within>
        <CityWithin city={cities[1]} name={MODEL_CITIES[1].name} ways={waysFrom(1)} />
      </div>
    </div>
  );
}
