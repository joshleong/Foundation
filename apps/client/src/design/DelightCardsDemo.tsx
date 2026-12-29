import { useState } from "react";
import { MARK_TONES } from "@foundation/protocol";
import { CardBar, CardButton, CardMore, CardPill } from "../components/CardChrome";
import { EditHint } from "../components/EditHint";
import { ExpandGlyph } from "../components/Fullscreen";
import { DRAWINGS, MenuGlyph, type MenuMark } from "../components/menuGlyphs";
import { NotePile } from "../components/NoteView";
import { ResizeOutline } from "../components/ResizeOutline";
import { StackIndex } from "../components/StackIndex";
import { FormatSheet } from "../components/TextView";
import "../components/card-feel.css";
import "../components/note-pile.css";

/** a note held still, in the grid's own markup */
function Sheet({ name, line, state = "", picked, outline, pile, onTurn, at = 0 }: { name: string; line: string; state?: string; picked?: boolean; outline?: boolean; pile?: string[]; onTurn?(): void; at?: number }) {
  return (
    <div className={`frame-anchor chrome-bar oncall-static ${state}`} style={{ width: 240, marginBlock: "var(--space-6) var(--space-7)" }}>
      {pile && <NotePile ids={pile} />}
      <div className={"frame-card note-card" + (picked ? " ctx-active" : "")}>
        <CardBar title={name} />
        <div className="frame-body note-body">
          <div className="note-inner card-fill" style={{ ["--h" as string]: "150px" }}>
            <div className="note-rendered rich-text" data-held="" contentEditable={false} suppressContentEditableWarning>
              <p>{line}</p>
            </div>
          </div>
        </div>
        <EditHint />
        {pile && (
          <button type="button" className="pile-tab" aria-label="Take this note off: drag it off the pile">
            <i />
            <span aria-hidden>Drag off the pile</span>
          </button>
        )}
        {picked && (
          <CardPill full={<CardButton label="Full screen"><ExpandGlyph /></CardButton>}>
            {pile && (
              <button type="button" className="stack-turn" aria-label={`Note ${at + 1} of ${pile.length + 1}: turn to the next`} onClick={onTurn}>
                <StackIndex at={at} total={pile.length + 1} />
              </button>
            )}
            <CardMore />
          </CardPill>
        )}
        {outline && <ResizeOutline shown />}
      </div>
    </div>
  );
}

/** Cards in the hand (2026-12-28): the line round an edge, a note's hints, a pile's index and tab, the menus' icons */
export function DelightCardsDemo() {
  const [at, setAt] = useState(0);
  const [look, setLook] = useState<Parameters<NonNullable<Parameters<typeof FormatSheet>[0]["onLook"]>>[0]>({});
  return (
    <div data-delight-cards-demo>
      <div className="adapt-row">
        <div className="oncall-cell">
          <Sheet name="Rim drive" line="It needs a second look before Friday." picked outline />
          <div className="effect-label">The pointer on an edge: one line round the card and its tools. The tools' outer corner pulls it too.</div>
        </div>
        <div className="oncall-cell">
          <Sheet name="Bearings" line="Point at it: the top shows its grain, and it says how to write in it." />
          <div className="effect-label">A note is picked up anywhere on its face. Double-click, or Enter when it is picked, to write.</div>
        </div>
        <div className="oncall-cell">
          <Sheet name="Quote" line="Held over by another note." state="is-stack-target" />
          <div className="effect-label">Before stacking: it settles back and two sheets fan out from under it</div>
        </div>
        <div className="oncall-cell">
          <Sheet name="Plan" line="The top one of three." picked pile={["pa", "pb"]} at={at} onTurn={() => setAt((a) => (a + 1) % 3)} />
          <div className="effect-label">A pile: the tab takes the top one off, the fraction turns to the next</div>
        </div>
      </div>
      <div className="adapt-row">
        <div className="oncall-cell">
          <div className="text-fx-menu is-specimen" role="menu" aria-label="Format">
            <FormatSheet {...(look as object)} onLook={(l) => setLook((was) => ({ ...was, ...l }))} />
          </div>
          <div className="effect-label">Format: a part for each thing, what it is now at its right ({MARK_TONES.length} colours and ink)</div>
        </div>
        <div className="oncall-cell">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 34px)", gap: "var(--space-2)", color: "var(--color-frost)" }}>
            {(Object.keys(DRAWINGS) as MenuMark[]).map((m) => (
              <span key={m} data-tip={m} style={{ display: "grid", placeItems: "center", height: 34 }}>
                <MenuGlyph mark={m} />
              </span>
            ))}
          </div>
          <div className="effect-label">The menus' icons, one family: 16 units, a 1.4 line, the thing acted on in a light tint</div>
        </div>
      </div>
    </div>
  );
}
