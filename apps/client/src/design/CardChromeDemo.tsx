import "../components/far-detail.css";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { CardBar, CardButton, CardDock, CardMore, CardRemove } from "../components/CardChrome";
import { ExpandGlyph } from "../components/Fullscreen";
import { FormatGlyph } from "../components/FormatToggle";
import { DEMO_CHANNELS, DEMO_MESSAGES } from "../chat/ChatDesign";
import { layoutTimeline } from "../chat/logic";
import { Timeline } from "../chat/Timeline";
import { Composer } from "../chat/Composer";
import type { MessageActions } from "../chat/Message";
import { ChatCardFrame, ChatCardHead } from "../panels/ChatCardView";
import { BareButton } from "../components/NoteView";
import { RichToolbar } from "../components/RichText";

/**
 * A card's chrome, on `#/design` ("Using a card"; DESIGN §5 Card chrome): the
 * bar fading into the reserved top row while the content holds
 * still, the note's formatting sliding down out of its foot while it's written
 * in, picked and lifted as one, the chat card with its paper taken away, the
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
  const note = cardClass.includes("note-card");
  const formatting = cardClass.includes("is-writing-bar");
  return (
    <div className={`frame-anchor chrome-bar chrome-demo oncall-static bar-rise${state ? ` ${state}` : ""}`} style={{ width: 300, ...style }}>
      <div className={`frame-card${cardClass ? ` ${cardClass}` : ""}`}>
        <CardBar title={glyph ? `${glyph}  ${name}` : name}>
          {note && (
            <>
              <CardButton className={formatting ? "format-toggle is-on" : "format-toggle"} label="Formatting" aria-pressed={formatting}>
                <FormatGlyph open={formatting} />
              </CardButton>
              <BareButton bare={cardClass.includes("is-bare")} onClick={() => {}} />
            </>
          )}
          {extras}
          <CardButton className="fs-open" label="Full screen"><ExpandGlyph /></CardButton>
          {note ? <CardMore /> : <CardDock />}
          <CardRemove />
        </CardBar>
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
 * C a checkbox column (tablecells.ts). Forward, it shows what the pointer finds (2026-12-14): the insert told on the
 * line between A and B, and the grey bumps that add a column and a row
 */
function TableCard({ forward, wide = 300 }: { forward: boolean; wide?: number }) {
  const rows = [
    ["Rim", "2", "TRUE"],
    ["Hub", "1", "FALSE"],
    ["Bearing", "4", "TRUE"],
  ];
  const types = ["text", "number", "checkbox"];
  return (
    <div className={`table-anchor carrier-demo-table${forward ? " is-hover" : ""}`} style={{ width: wide }}>
      <div className="table-card">
        <CardBar kind="table" title="Parts" data-far-name="Parts">
          <CardButton label="Open as a sheet">▤</CardButton>
          <CardDock />
          <CardRemove label="Delete table" />
        </CardBar>
        <div className="sheet-wrap">
        <div className="sheet" style={{ gridTemplateColumns: "44px repeat(3, 1fr)", gridTemplateRows: "28px repeat(3, 34px)", ["--sheet-w" as string]: "298px", ["--sheet-h" as string]: "130px" }}>
          <div className="corner" style={{ gridColumn: 1, gridRow: 1 }} />
          {["A", "B", "C"].map((c, i) => (
            <div key={c} className="colhead" style={{ gridColumn: i + 2, gridRow: 1 }} data-col-type={types[i]}>
              {types[i] === "number" && <span className="colhead-type">#</span>}
              {types[i] === "checkbox" && <span className="colhead-type">☑</span>}
              <span>{c}</span>
              {forward && i === 1 && (
                <span className="table-insert is-col is-shown" aria-hidden>
                  <span className="table-insert-pip">+</span>
                </span>
              )}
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
        <span className="table-bump is-col" style={{ height: 28 }} aria-hidden>+</span>
        <span className="table-bump is-row" style={{ width: 44 }} aria-hidden>+</span>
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
      state={bare ? "is-hover" : undefined}
      cardClass={`panel-card kind-chat${bare ? " is-bare" : ""}`}
      style={{ width: 360 }}
      extras={
        <BareButton bare={bare} onClick={() => {}} />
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

export function CardChromeDemo() {
  return (
    <div className="adapt-row" data-card-chrome>
      <div className="oncall-cell">
        <Card name="Rim drive" cardClass="note-card">
          <Note />
        </Card>
        <div className="effect-label">The first line stays put. Select the note to show its tools in the space above the text.</div>
      </div>
      {/* the carrier (2026-12-06): the chrome and a 4 px rim are one light grey carrier the white face sits on */}
      <div className="oncall-cell" data-carrier-demo>
        <Card name="Rim drive" state="is-hover" cardClass="note-card ctx-active">
          <Note />
        </Card>
        <div className="effect-label">Picked (2026-12-11): it comes up off the paper by --lift-picked on --shadow-picked, and its bar and rim go a step darker (--color-carrier-picked). No line is drawn round it. The corners are the card's + 4, concentric with the face's</div>
      </div>
      <div className="oncall-cell" data-picked-bare>
        <Card name="Rim drive" state="is-hover" cardClass="note-card is-bare ctx-active">
          <Note />
        </Card>
        <div className="effect-label">Picked, with its background away: the same dashes, in ink. Nothing to lift, so no lift and no shade; the eye says it is see-through</div>
      </div>
      <div className="oncall-cell">
        <Card name="Rim drive" state="is-hover" cardClass="note-card ctx-active">
          <Note scrolling />
        </Card>
        <div className="effect-label">Picked, with more in it than fits: the bar on the face's top edge (36 tall, the carrier's head), a 2 px line by the edge says there is more</div>
      </div>
      {/* resizing reads on the carrier (2026-12-08): the rim's side or corner under the pointer takes --carrier-grab */}
      <div className="oncall-cell" data-carrier-grab="side">
        <Card name="Rim drive" state="is-hover" cardClass="note-card" grab="e">
          <Note />
        </Card>
        <div className="effect-label">Pointer on its right edge: that side of the rim is --carrier-grab, 4 px on the face's edge; pull it to size the card</div>
      </div>
      <div className="oncall-cell" data-carrier-grab="corner">
        <Card name="Rim drive" state="is-hover" cardClass="note-card" grab="se">
          <Note />
        </Card>
        <div className="effect-label">Pointer on its corner: the rim's corner, concentric with the face's. No gleam, nothing blue, nothing at rest</div>
      </div>
      <div className="oncall-cell" data-carrier-table="rest">
        <TableCard forward={false} />
        <div className="effect-label">The table keeps its name and tools visible above the cells.</div>
      </div>
      <div className="oncall-cell" data-carrier-table="forward">
        <TableCard forward />
        <div className="effect-label">Hovering reveals the table’s rim and resize corner. The cells stay in place.</div>
      </div>
      {/* drawn small (2026-12-18, lib/farDetail.ts): a section under half size draws its cards as their shape */}
      <div className="oncall-cell" data-far-demo>
        <div style={{ width: 300, height: 190, overflow: "hidden" }}>
          <div data-far="1" style={{ ["--far-k" as string]: 2, width: 700, transform: "scale(0.43)", transformOrigin: "0 0", display: "flex", gap: 24, alignItems: "flex-start" }}>
            <TableCard forward={false} wide={340} />
            <div style={{ display: "grid", gap: 24 }}>
              <div className="frame-card note-card" style={{ width: 320, position: "relative" }}>
                <Note />
              </div>
              <div className="frame-card panel-card kind-connector" style={{ width: 320, position: "relative" }}>
                <div className="frame-body panel-body" style={{ padding: "48px 16px 16px" }}>
                  <p>Live · 3 stations · checked 12 s ago</p>
                  <p>Open alerts: 2</p>
                </div>
                <span className="far-name" aria-hidden>FactoryForm</span>
              </div>
            </div>
          </div>
        </div>
        <div className="effect-label">Drawn under half size, a section's cards are their shape: a table's and a panel's name at a size that reads over its top edge, cells, a note's lines and a panel's words as bars their own length, headings kept. Nothing moves when the words come back.</div>
      </div>
      <div className="oncall-cell is-writing-demo">
        <Card
          name="Rim drive"
          state="is-hover"
          cardClass="note-card is-writing-bar ctx-active"
          after={
            <div className="rich-bar-slot is-under">
              <RichToolbar marks={{ bold: false, italic: false, underline: false, strike: false, ul: false, ol: false, quote: false, style: "p" }} size="m" />
            </div>
          }
        >
          <Note writing />
        </Card>
        <div className="effect-label">Open formatting to edit the text. The tools appear below the note and the words stay in place.</div>
      </div>
      <div className="oncall-cell is-chat-demo">
        <ChatCard bare={false} />
        <div className="effect-label">Move over a chat card to see its controls. The conversation stays in place.</div>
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
