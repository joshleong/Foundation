/**
 * #/design: a city card (city/CityView.tsx). First the towns (city/town): one for each kind of work, as they lie on a section,
 * a building of every form, one with houses at every step of being built and rebuilt, and a town full screen. The three model cities (cityModel.ts) as they lie on a section, with no card
 * round them, open ground before anyone builds, and full screen. Specimens only: nothing here is on a board or is sent.
 */
import { CITY_WORKS, placeOfSession, cityTrade, TOWN_CARD_W, TOWN_H, TOWN_WORKS, townCardH, type City } from "@foundation/protocol";
import { useState } from "react";
import type { WayOut } from "../city/cities";
import { CityFace, CityWithin } from "../city/CityView";
import { TownWithin } from "../city/town/TownView";
import { MODEL_CITIES, MODEL_WAYS, modelCity } from "./cityModel";
import { AgentPlacePage } from "../city/AgentPlaceView";
import { CodeSessionPage, type CodeSessionRead, type PlaceView } from "../shell/CodeSessionRead";
import { madeUpTalk, madeUpTownSessions, modelSessionTowns } from "./sessionTownModel";
import { buildingTown, formsCity, modelTown } from "./townModel";

const cities = MODEL_CITIES.map((m, i) => modelCity(m, `model-${i}`));
const towns = CITY_WORKS.map((w, i) => modelTown(w, i + 1));
const [sessionCity, sessionSuburb] = modelSessionTowns(Date.now());
/** the reading of a session, with made-up words in place of this computer's */
const MadeUpReader: typeof CodeSessionRead = ({ s, onClose, closeLabel }) => <CodeSessionPage s={s} view={{ talk: madeUpTalk(s), error: null }} onClose={onClose} closeLabel={closeLabel} />;
/** where its agent is, in the made-up city; another is picked as on the grid, and stays in the column */
function MadeUpPlace({ s }: React.ComponentProps<PlaceView>) {
  const [who, setWho] = useState(s);
  const at = placeOfSession([sessionCity, sessionSuburb], who);
  return <AgentPlacePage s={who} at={at && { ...at, onGrid: false }} onPick={setWho} onFound={() => {}} />;
}
const working = madeUpTownSessions(Date.now()).find((s) => s.working)!;
const forms = formsCity();
const building = buildingTown();
const open: City = { ...cities[0], id: "model-open", citizens: [], lands: [], streets: [], districts: [], buildings: [], memories: [], customs: [] };
const waysFrom = (i: number): WayOut[] =>
  MODEL_WAYS.flatMap((w, n) => {
    const to = w.from === i ? w.to : w.to === i ? w.from : null;
    return to === null ? [] : [{ link: `w${n}`, to: cities[to].id, name: MODEL_CITIES[to].name, way: w.way, sends: cityTrade(cities[i], cities[to]), receives: cityTrade(cities[to], cities[i]) }];
  });

/** the session column as it stands beside the grid */
const Column = ({ of, children }: { of: "read" | "place"; children: React.ReactNode }) => (
  <div style={{ width: 420, height: 820, boxShadow: "0 0 0 1px var(--color-line)" }} data-design-session={of}>
    {children}
  </div>
);
function Card({ city, name, ways, w, h }: { city: City; name: string; ways: WayOut[]; w: number; h: number }) {
  return (
    <div style={{ width: w, height: h }} data-design-city={name}>
      <CityFace city={city} name={name} ways={ways} />
    </div>
  );
}

/** one open full screen, at a size that fits the page */
const Screen = ({ is, w, h, children }: { is: "town" | "city"; w: number; h: number; children: React.ReactNode }) => (
  <div style={{ position: "relative", width: w, height: h, overflow: "hidden", boxShadow: "0 0 0 1px var(--color-line)" }} data-design-within={is}>
    {children}
  </div>
);

export function CityDemo() {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-6)" }}>
      {towns.map((t, i) => (
        <Card key={t.id} city={t} name={TOWN_WORKS[CITY_WORKS[i]].label} ways={[]} w={i ? 640 : 1300} h={((i ? 640 : 1300) * townCardH(t.head.deep ?? TOWN_H)) / TOWN_CARD_W} />
      ))}
      <Card city={forms} name="Every form" ways={[]} w={1300} h={(1300 * townCardH(forms.head.deep ?? TOWN_H)) / TOWN_CARD_W} />
      <Card city={building} name="Being built" ways={[]} w={1300} h={812} />
      <Screen is="town" w={1300} h={760}>
        <TownWithin city={towns[3]} name={TOWN_WORKS.design.label} ways={[]} />
      </Screen>
      <Card city={sessionCity} name="Session city" ways={[]} w={1300} h={(1300 * townCardH(sessionCity.head.deep ?? TOWN_H)) / TOWN_CARD_W} />
      <Card city={sessionSuburb} name="Session suburb" ways={[]} w={900} h={(900 * townCardH(sessionSuburb.head.deep ?? TOWN_H)) / TOWN_CARD_W} />
      <Screen is="town" w={1300} h={820}>
        <TownWithin city={sessionCity} name="Session city" ways={[]} Reader={MadeUpReader} />
      </Screen>
      <Column of="read">
        <MadeUpReader s={{ ...madeUpTownSessions(Date.now())[0], working: true }} />
      </Column>
      <Column of="place">
        <CodeSessionPage s={working} view={{ talk: madeUpTalk(working), error: null }} onClose={() => {}} Place={MadeUpPlace} startInCity />
      </Column>
      {cities.map((c, i) => (
        <Card key={c.id} city={c} name={MODEL_CITIES[i].name} ways={waysFrom(i)} w={i ? 520 : 880} h={i ? 325 : 550} />
      ))}
      <Card city={open} name="Newfield" ways={[]} w={320} h={200} />
      <Screen is="city" w={1100} h={680}>
        <CityWithin city={cities[1]} name={MODEL_CITIES[1].name} ways={waysFrom(1)} />
      </Screen>
    </div>
  );
}
