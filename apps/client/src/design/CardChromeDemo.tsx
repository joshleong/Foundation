import { useMemo, type CSSProperties, type ReactNode } from "react";
import { DEMO_CHANNELS, DEMO_MESSAGES } from "../chat/ChatDesign";
import { layoutTimeline } from "../chat/logic";
import { Timeline } from "../chat/Timeline";
import { Composer } from "../chat/Composer";
import type { MessageActions } from "../chat/Message";
import { ChatCardFrame, ChatCardHead } from "../panels/ChatCardView";
import { BareGlyph, MarkdownGlyph } from "../components/NoteView";
import { RichToolbar } from "../components/RichText";

/**
 * A card's chrome, on `#/design` ("Using a card"; DESIGN §5 Card chrome): the
 * bar of every card sliding up out of its top edge while what's in it holds
 * still, the note's formatting sliding down out of its foot while it's written
 * in, one ring round all of it, the chat card with its paper taken away, the
 * 2 px scroll line, the resize gleam, and a removal that asks first. A file's
 * tray is CadLooksDemo's. The same classes the grid's cards wear
 * (components/ObjectFrame.tsx), so what is drawn here is what ships. The first
 * card is live: put the pointer on it. The others hold a state still.
 */

const LINES = [
  "Rim drive, rev C",
  "Bearing seat reamed to H7; the press fit holds at 60 °C.",
  "Stator potted in two pours. The second one cured overnight.",
  "Thrust measured on the pond rig: 41 N at 600 W.",
  "Next: the 5-blade ring, then the duct with the longer lip.",
  "Open: salt fog on the magnet coating, and the cable gland.",
  "Supplier quotes are in the Supply section, three of five back.",
  "Review with Ada on Thursday.",
];

function Card({ state, name, glyph, cardClass = "", extras, children, after, style, grab }: { state?: string; name: string; glyph?: string; cardClass?: string; extras?: ReactNode; children: ReactNode; after?: ReactNode; grab?: "e" | "se"; style?: CSSProperties }) {
  return (
    <div className={`frame-anchor chrome-bar chrome-demo oncall-static bar-rise${state ? ` ${state}` : ""}`} style={{ width: 300, ...style }}>
      <div className={`frame-card${cardClass ? ` ${cardClass}` : ""}`}>
        <div className="frame-header">
          <div className="grip mini">
            <span />
            <span />
          </div>
          <span className="frame-title">
            {glyph ? `${glyph}  ` : ""}
            {name}
          </span>
          <div className="header-actions">
            {extras}
            <button className="icon-btn" aria-label="Full screen" data-tip="Full screen">
              ⤢
            </button>
            <button className="icon-btn float-btn" aria-label="Float freely" data-tip="Float freely">
              ⌗
            </button>
            <button className="icon-btn is-remove" aria-label="Remove" data-tip="Remove">
              ✕
            </button>
          </div>
        </div>
        {children}
        {after}
        {/* its edges resize it too: right, bottom and (floating) left; under the pointer the carrier's rim there takes the grab tone */}
        <div className={`frame-edge is-e${grab === "e" ? " is-grab-demo" : ""}`} aria-hidden />
        <div className="frame-edge is-s" aria-hidden />
        <div className="frame-edge is-w" aria-hidden />
        <div className="frame-edge is-sw" aria-hidden />
        <div className={`map-resize${grab === "se" ? " is-grab-demo" : ""}`} data-tip="Resize" />
      </div>
    </div>
  );
}

/**
 * a table as it is on the grid (TableView's classes): its head is its carrier, the grey bar with its name and icons
 * at rest too, the rim joining it forward; its row and column headers white (2026-12-09); column B a number column,
 * C a checkbox column (tablecells.ts)
 */
function TableCard({ forward }: { forward: boolean }) {
  const rows = [
    ["Rim", "2", "TRUE"],
    ["Hub", "1", "FALSE"],
    ["Bearing", "4", "TRUE"],
  ];
  const types = ["text", "number", "checkbox"];
  return (
    <div className={`table-anchor carrier-demo-table${forward ? " is-hover" : ""}`} style={{ width: 300 }}>
      <div className="table-card">
        <div className="table-header" style={{ height: 44 }}>
          <div className="grip">
            <span />
            <span />
            <span />
          </div>
          <span className="table-name">Parts</span>
          <div className="header-actions">
            <button className="icon-btn" aria-label="Open as a sheet" data-tip="Open as a sheet">
              ▤
            </button>
            <button className="icon-btn float-btn" aria-label="Float freely" data-tip="Float freely">
              ⌗
            </button>
            <button className="icon-btn is-remove" aria-label="Delete table" data-tip="Delete table">
              ✕
            </button>
          </div>
        </div>
        <div className="sheet" style={{ gridTemplateColumns: "44px repeat(3, 1fr)", gridTemplateRows: "28px repeat(3, 34px)" }}>
          <div className="corner" style={{ gridColumn: 1, gridRow: 1 }} />
          {["A", "B", "C"].map((c, i) => (
            <div key={c} className="colhead" style={{ gridColumn: i + 2, gridRow: 1 }} data-col-type={types[i]}>
              {types[i] === "number" && <span className="colhead-type">#</span>}
              {types[i] === "checkbox" && <span className="colhead-type">☑</span>}
              <span>{c}</span>
            </div>
          ))}
          {rows.map((_, r) => (
            <div key={r} className="rownum" style={{ gridColumn: 1, gridRow: r + 2 }}>
              {r + 1}
            </div>
          ))}
          {rows.flatMap((row, r) =>
            row.map((v, c) => (
              <div key={`${r}:${c}`} className={"cell" + (types[c] === "number" ? " num" : "")} style={{ gridColumn: c + 2, gridRow: r + 2 }} data-col-type={types[c] === "text" ? undefined : types[c]}>
                {types[c] === "checkbox" ? (
                  <span className={"cell-check" + (v === "TRUE" ? " is-on" : "")} role="checkbox" aria-checked={v === "TRUE"} aria-label={`C${r + 1}`}>
                    {v === "TRUE" && "✓"}
                  </span>
                ) : (
                  <span className="cell-text">{v}</span>
                )}
              </div>
            )),
          )}
        </div>
        <div className={`map-resize table-resize${forward ? " is-grab-demo" : ""}`} />
      </div>
    </div>
  );
}

const Note = ({ scrolling = false, writing = false }: { scrolling?: boolean; writing?: boolean }) => (
  <div className="frame-body note-body">
    <div className="note-inner card-fill" style={{ ["--h" as string]: "190px" }}>
      <div className={`note-rendered rich-text${scrolling ? " is-scrolling" : ""}${writing ? " is-writing" : ""}`}>
        {LINES.map((l, i) => (i === 0 ? <h3 key={i}>{l}</h3> : <p key={i}>{l}</p>))}
      </div>
    </div>
  </div>
);

/** the note's own two buttons in its bar */
const noteButtons = (
  <>
    <button className="icon-btn note-bare-btn" aria-label="No background" data-tip="Hide the background">
      <BareGlyph off={false} />
    </button>
    <button className="icon-btn note-md-btn" aria-label="Markdown" data-tip="Write it as markdown">
      <MarkdownGlyph />
    </button>
  </>
);

const NOOP: MessageActions = { react: () => {}, reply: () => {}, pin: () => {}, copyLink: () => {}, markUnread: () => {}, edit: () => {}, saveEdit: () => {}, cancelEdit: () => {}, remove: () => {} };
const ME = { id: "u_josh", name: "Josh Leong", handle: "josh.leong", color: "var(--viz-2)" };

/** a chat card on a grid, its bar up: with its paper, or without */
function ChatCard({ bare }: { bare: boolean }) {
  const shroud = DEMO_CHANNELS[0];
  const items = useMemo(() => layoutTimeline(DEMO_MESSAGES.filter((m) => m.type !== "huddle").slice(-4), { meId: ME.id }), []);
  return (
    <Card
      name={shroud.name ?? "fan-shroud"}
      glyph="#"
      state="is-hover"
      cardClass={`panel-card kind-chat${bare ? " is-bare" : ""}`}
      style={{ width: 360 }}
      extras={
        <button className={`icon-btn note-bare-btn${bare ? " is-on" : ""}`} aria-pressed={bare} aria-label="No background" data-tip={bare ? "Show the background" : "Hide the background"}>
          <BareGlyph off={bare} />
        </button>
      }
    >
      <div className="frame-body panel-body panel-chat">
        <div className="panel-inner card-fill" style={{ ["--h" as string]: "400px" }}>
          <div className={`chat-card is-open${bare ? " is-bare" : ""}`} data-chat-card-demo-bare={bare ? "1" : "0"}>
            <ChatCardFrame
              head={<ChatCardHead channel={shroud} meId={ME.id} online={[]} who={{ faces: [], agents: [] }} unread={2} onOpen={() => {}} />}
              timeline={<Timeline items={items} me={ME} actions={NOOP} srcOf={() => "#"} />}
              foot={<Composer channel="ch_shroud" placeholder="Message #fan-shroud" people={[]} agents={[]} channels={[]} compact autoFocus={false} onSend={() => {}} />}
              quiet={<div className="chat-card-quiet" />}
            />
          </div>
        </div>
      </div>
    </Card>
  );
}

/** a section, its head at rest or forward (the pointer on it): the same classes as SectionView's */
function SectionHead({ forward }: { forward: boolean }) {
  return (
    <div className="carrier-demo-section">
      <div className={`section-card${forward ? " is-hover" : ""}`}>
        <div className="section-header" style={{ height: 42 }}>
          <button type="button" className="section-name">Propulsion</button>
          <span className="section-coords">B2</span>
          <span className="section-count">3</span>
        </div>
        <div className="section-body" />
      </div>
    </div>
  );
}

export function CardChromeDemo() {
  return (
    <div className="adapt-row" data-card-chrome>
      <div className="oncall-cell">
        <Card name="Rim drive" state="is-live-demo" cardClass="note-card" extras={noteButtons}>
          <Note />
        </Card>
        <div className="effect-label">Live: put the pointer on it. The bar and a 4 px rim grow out from behind the note as one light grey carrier, quickly and without a fade; the note doesn't move</div>
      </div>
      <div className="oncall-cell">
        <Card name="Rim drive" cardClass="note-card" extras={noteButtons}>
          <Note />
        </Card>
        <div className="effect-label">At rest: the face alone (its paper, hairline and corners); no bar, no scroll line, no corner</div>
      </div>
      {/* the carrier (2026-12-06): the chrome and a 4 px rim are one light grey carrier the white face sits on */}
      <div className="oncall-cell" data-carrier-demo>
        <Card name="Rim drive" state="is-hover" cardClass="note-card ctx-active" extras={noteButtons}>
          <Note />
        </Card>
        <div className="effect-label">The carrier, chosen: the bar and the rim are one --carrier, its corners the card's + 4, concentric with the face's; the face keeps its place by the pixel; one ring round the carrier</div>
      </div>
      <div className="oncall-cell" data-carrier-section="rest">
        <SectionHead forward={false} />
        <div className="effect-label">A section at rest: its name and pills on its own paper</div>
      </div>
      <div className="oncall-cell" data-carrier-section="forward">
        <SectionHead forward />
        <div className="effect-label">Pointer on the section: its head is its carrier, the same tone sliding down out of its top edge on the cards' clock, and 4 px of it round the section</div>
      </div>
      <div className="oncall-cell">
        <Card name="Rim drive" state="is-hover" cardClass="note-card" extras={noteButtons}>
          <Note scrolling />
        </Card>
        <div className="effect-label">Pointer on it: the bar on the face's top edge (36 tall, the carrier's head), a 2 px line by the edge says there is more</div>
      </div>
      {/* resizing reads on the carrier (2026-12-08): the rim's side or corner under the pointer takes --carrier-grab */}
      <div className="oncall-cell" data-carrier-grab="side">
        <Card name="Rim drive" state="is-hover" cardClass="note-card" extras={noteButtons} grab="e">
          <Note />
        </Card>
        <div className="effect-label">Pointer on its right edge: that side of the rim is --carrier-grab, 4 px on the face's edge; pull it to size the card</div>
      </div>
      <div className="oncall-cell" data-carrier-grab="corner">
        <Card name="Rim drive" state="is-hover" cardClass="note-card" extras={noteButtons} grab="se">
          <Note />
        </Card>
        <div className="effect-label">Pointer on its corner: the rim's corner, concentric with the face's. No gleam, nothing blue, nothing at rest</div>
      </div>
      <div className="oncall-cell" data-carrier-table="rest">
        <TableCard forward={false} />
        <div className="effect-label">A table at rest: its name on its own paper, the face's hairline, no bar</div>
      </div>
      <div className="oncall-cell" data-carrier-table="forward">
        <TableCard forward />
        <div className="effect-label">Pointer on the table: its head is its carrier, rising out of the cells' top edge, with the same 4 px rim; its corner is the rim's</div>
      </div>
      <div className="oncall-cell is-writing-demo">
        <Card
          name="Rim drive"
          state="is-hover"
          cardClass="note-card is-writing-bar ctx-active"
          extras={noteButtons}
          after={
            <div className="rich-bar-slot is-under">
              <RichToolbar marks={{ bold: false, italic: false, underline: false, strike: false, ul: false, ol: false, quote: false, style: "p" }} size="m" />
            </div>
          }
        >
          <Note writing />
        </Card>
        <div className="effect-label">Writing: the bar above, the formatting (40 tall) slid down out of the foot, one ring round all three; the words keep their place</div>
      </div>
      <div className="oncall-cell is-chat-demo">
        <ChatCard bare={false} />
        <div className="effect-label">A chat card, pointer on it: its bar slides out the same way; the conversation holds still</div>
      </div>
      <div className="oncall-cell is-chat-demo">
        <ChatCard bare />
        <div className="effect-label">Background off: the conversation stands on the section; the composer keeps its paper, the dashed edge shows under the pointer</div>
      </div>
      <div className="oncall-cell">
        <Card name="Taro" glyph="☺" state="is-confirming">
          <div className="confirm-pop frame-confirm" role="alertdialog" aria-label="Remove Taro?">
            <span>
              Remove <b>Taro</b>? Its pictures and files stay in the archive.
            </span>
            <span className="frame-confirm-acts">
              <button className="confirm-btn danger">Remove</button>
              <button className="confirm-btn">Keep</button>
            </span>
          </div>
          <div className="frame-body panel-body">
            <div className="panel-inner card-fill" style={{ ["--h" as string]: "190px" }}>
              <p style={{ margin: 0, padding: "var(--space-5)", color: "var(--color-dim)", font: "400 var(--text-12) / 1.4 var(--font-sans)" }}>A character is asked about before its card goes: it leaves every council with it.</p>
            </div>
          </div>
        </Card>
        <div className="effect-label">Removing a card that would lose something asks first, on the card</div>
      </div>
    </div>
  );
}
