/** Towns for #/design and the tests: what `found_city` lays out for a kind of work, with people in it, and one that is only a sheet of every form. Nothing here is on a board. */
import {
  formParts, generateTown, placeCitizen, TOWN_BASES, TOWN_CROWNS, TOWN_FORM_KINDS, TOWN_FORMS, TOWN_SKINS, TOWN_WORKS, townForm,
  type City, type CityWho, type CityWork, type TownForm,
} from "@foundation/protocol";

const by: CityWho = { name: "Astra", kind: "agent", citizen: "astra" };
const PEOPLE = ["Astra", "Opus", "Tern", "Marlow", "Ines", "Kite", "Rowan", "Sable", "Juno", "Wick"];
const START = Date.UTC(2026, 11, 28);

export function modelTown(work: CityWork, seed: number, people = 8): City {
  const plan = generateTown(work, seed);
  let n = 0;
  const made = (pre: string) => ({ id: `${pre}${++n}`, by, at: START + n * 60_000 });
  let city: City = {
    id: `town-${work}-${seed}`,
    head: { is: "city", by, at: START, work, ...(TOWN_WORKS[work].deep ? { deep: TOWN_WORKS[work].deep } : {}) },
    citizens: [],
    streets: plan.streets.map((p) => ({ is: "street", ...made("s"), ...p })),
    lands: plan.lands.map((l) => ({ is: "land", ...made("l"), ...l })),
    districts: [],
    buildings: plan.buildings.map((b) => ({ is: "building", ...made("b"), ...b, parts: formParts(b.form) })),
    memories: [],
    customs: [],
  };
  for (const name of PEOPLE.slice(0, people)) city = { ...city, citizens: [...city.citizens, { is: "citizen", id: name.toLowerCase(), name, since: START, ...placeCitizen(city) }] };
  // two who know each other visit
  if (people > 1) city.memories.push({ is: "memory", id: "m1", of: "astra", kind: "friend", text: "Opus and I raised the hall together.", at: START, with: ["opus"] });
  return city;
}

/** every form there is, in rows, then one tower with each skin and four of the roofs, to see its parts change places */
export function formsCity(): City {
  const kinds: Array<{ name: string; form: TownForm }> = [
    ...TOWN_FORM_KINDS.map((kind, i) => ({ name: TOWN_FORMS[kind].label, form: townForm(kind, i + 1) })),
    ...TOWN_SKINS.map((skin, i) => ({ name: `Tower, ${skin}`, form: { ...townForm("tower", 3), make: { skin, crown: TOWN_CROWNS[i * 2 + 1], base: TOWN_BASES[i] } } })),
  ];
  // a row of tall ones stands further from the one behind it
  const rows: number[] = [];
  for (let i = 0; i < kinds.length; i += 4) rows.push((rows.at(-1) ?? -18) + Math.max(52, ...kinds.slice(i, i + 4).map((k) => k.form.h * 1.5 + 34)));
  const at = (i: number): [number, number] => [32 + (i % 4) * 58, rows[Math.floor(i / 4)]];
  return {
    ...modelTown("care", 1, 0),
    id: "town-forms",
    head: { is: "city", by, at: START, work: "care", deep: Math.round(rows.at(-1)! + 40) },
    streets: [],
    lands: [],
    buildings: kinds.map(({ name, form }, i) => ({ is: "building" as const, id: `f${i}`, by, at: START + i, kind: "hall" as const, name, pos: at(i), angle: -32, form, parts: formParts(form) })),
  };
}

/** a town going up: every other building somewhere on its way, some of them where a smaller one stood, held still as they are */
export function buildingTown(): City {
  const c = modelTown("making", 2);
  const [now, long] = [Date.now(), 400 * 24 * 3600_000];
  const sites = c.buildings.filter((b) => b.form && b.form.kind !== "well" && b.form.kind !== "station" && b.kind !== "cafe");
  return {
    ...c,
    id: "town-building",
    buildings: c.buildings.map((b) => {
      const n = sites.indexOf(b);
      if (n < 0 || n % 2) return b;
      const at = now - long * (0.06 + 0.88 * (n / sites.length));
      return { ...b, raise: { by, at, until: at + long, after: "town" as const, ...(n % 4 ? {} : { was: townForm("cottage", n + 1) }) } };
    }),
  };
}
