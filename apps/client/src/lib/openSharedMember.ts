import { GRID_PLACE } from "@foundation/protocol";
import { openCouncil, selectSeat } from "./councilOpen";
import { requestSnap } from "../state/store";
import { setUi } from "../state/ui";

/** The directory and an existing name in Add both open the member on its original council. */
export function selectSharedMember(place: string, id: string) {
  if (place !== GRID_PLACE) requestSnap({ kind: "section", id: place });
  openCouncil(place === GRID_PLACE ? { kind: "board" } : { kind: "section", id: place });
  selectSeat(`${place}:${id}`, true);
  setUi({ agentInfo: true });
}
