import { getState, requestSnap } from "../state/store";
import { toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { MeetingGlyph } from "./MeetingGlyph";

/** Follow a Council answer to its current card. A saved line can outlive the card. */
export function HuddleWork({ card, board }: { card: string; board?: string | null }) {
  const table = card.startsWith("tbl_");
  const show = () => {
    if (board && activeBoard()?.boardId !== board) return;
    const state = getState();
    if (!(table ? state.tables[card] : state.notes[card])) {
      return toast("This card is no longer on the open Grid.", "warn");
    }
    requestSnap({ kind: "object", id: card });
  };
  return <button type="button" className="f-pill huddle-work" onClick={show} disabled={!!board && activeBoard()?.boardId !== board}>
    {table ? "Show table on Grid" : "Show note on Grid"}<MeetingGlyph name="next" />
  </button>;
}
