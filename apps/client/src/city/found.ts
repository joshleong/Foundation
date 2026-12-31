/** A person founds a city on this grid: the server's own tool, so its founder is the session's to say. */
import { TOWN_WORKS, uid, type CityWork } from "@foundation/protocol";
import { api } from "../lib/api";
import { getState, objectsInSection } from "../state/store";
import { toast } from "../state/ui";
import { activeBoard } from "../sync/board";

const NAMES = ["Meridian", "Ringwater", "Highfield", "Lanternport", "Alderhaven", "Stonebridge", "Saltmarsh", "Fernmoor", "Kestrel Bay", "Northlight", "Millrace", "Windfall"];
export async function foundCity(section: string, name?: string, work?: CityWork) {
  const taken = new Set(Object.values(getState().panels).filter((p) => p.panel === "city").map((p) => p.name));
  const called = name?.slice(0, 60) ?? NAMES.find((n) => !taken.has(n)) ?? "New city";
  try {
    await api(`/api/boards/${encodeURIComponent(activeBoard()?.boardId ?? "company")}/tools/found_city`, { method: "POST", json: { name: called, section, ...(work ? { work } : {}), request_id: uid("ct") } });
    toast(work ? `Founded ${called}, a town for ${TOWN_WORKS[work].about}` : `Founded ${called}`);
  } catch (e) {
    toast((e as Error).message, "bad");
  }
}

/** a city of this computer's coding sessions and its suburb, each in a section of its own, a railway and a road between them (protocol sessiontown.ts) */
export async function foundSessionTowns(at?: string) {
  const tool = async <T,>(name: string, json: Record<string, unknown>) => (await api<{ result: T }>(`/api/boards/${encodeURIComponent(activeBoard()?.boardId ?? "company")}/tools/${name}`, { method: "POST", json: { ...json, request_id: uid("ct") } })).result;
  try {
    const cards: string[] = [];
    for (const [name, work] of [["Session city", "capital"], ["Session suburb", "making"]] as const) {
      // the section in use is the city's, if there is nothing in it yet
      const bare = work === "capital" && at && getState().sections[at] && !objectsInSection(at).length;
      const section = bare ? await tool<{ id: string }>("rename_section", { section: at, name }) : await tool<{ id: string }>("add_section", { name });
      cards.push((await tool<{ id: string }>("found_city", { name, section: section.id, work, of: "sessions" })).id);
    }
    for (const way of ["rail", "highway"]) await tool("link_cities", { from: cards[0], to: cards[1], way });
    toast("Founded a city and a suburb of your coding sessions");
  } catch (e) {
    toast((e as Error).message, "bad");
  }
}
