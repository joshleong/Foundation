/** A person founds a city on this grid: the server's own tool, so its founder is the session's to say. */
import { TOWN_WORKS, uid, type CityWork } from "@foundation/protocol";
import { api } from "../lib/api";
import { getState } from "../state/store";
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
