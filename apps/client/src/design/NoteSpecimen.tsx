/** `#/design` → Note pages: a note full size, held still: its line, its ribbon, a table, and its panel (notes/NoteFrame.tsx). */
import { BackToGrid } from "../components/BackToGrid";
import { RichNote } from "../components/RichText";
import { MenuGlyph } from "../components/menuGlyphs";
import { NoteFrame } from "../notes/NoteFrame";
import type { NoteMeta } from "../state/store";

const MD = "Everything the first rotor needs, and who has it.\n\n## Specs\n\n| Part | Weight | Who |\n| --- | --- | --- |\n| Hub | 120 g | Ada |\n| Blades | 86 g | Kai |\n\n> [!WARNING] Hot when it runs.\n\n## To do\n\n- [x] Balance the rotor\n- [ ] Ask Acme for a quote\n\n### Later\n\nA second one in carbon.";
const NOTE = { id: "design-note", kind: "note", name: "Rotor plan", text: MD, size: "m" } as unknown as NoteMeta;

export function NoteSpecimen() {
  return (
    <div className="design-note-page" data-design-note inert>
      <NoteFrame
        place={{ inset: 0 }}
        hook={{ "data-design": "note" }}
        open
        lead={<BackToGrid onClick={() => {}} />}
        path={
          <>
            <span className="note-page-crumb">Operations</span>
            <span className="note-page-crumb">Motors</span>
          </>
        }
        name={NOTE.name}
        text={MD}
        canWrite
        write={() => {}}
        acts={
          <span className="rich-btn">
            <MenuGlyph mark="onGrid" />
          </span>
        }
        heading={<input className="note-page-title" defaultValue={NOTE.name} readOnly aria-label="The note's title" />}
      >
        {(ribbon) => (
          <div className="note-inner note-page-body" data-size="m">
            <RichNote note={NOTE} ribbon={ribbon} words={{ text: MD, write: () => {}, history: () => null, readOnly: false }} />
          </div>
        )}
      </NoteFrame>
    </div>
  );
}
