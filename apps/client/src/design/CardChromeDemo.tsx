import "../components/far-detail.css";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { CardBar, CardButton, CardMore, CardPill } from "../components/CardChrome";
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
import { AgentPill } from "../characters/AgentPill";
import { FLOWFORM } from "../backend/line";
import { inkWords } from "../ink/surface";
import { InkDemo } from "./InkDemo";
import { SettleDemo } from "./SettleDemo";

/** Grid components held in the states shown on the design page. */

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
    <div className={`frame-anchor chrome-bar bar-rise chrome-demo oncall-static${state ? ` ${state}` : ""}`} style={{ width: 300, ...style }}>
      <div className={`frame-card${cardClass ? ` ${cardClass}` : ""}`}>
        <CardBar title={glyph ? `${glyph}  ${name}` : name}>
          {note && <AgentPill name="Wren" />}
        </CardBar>
        {cardClass.includes("ctx-active") && <CardPill full={<CardButton className="fs-open" label="Full screen"><ExpandGlyph /></CardButton>}>
          {note && (
            <CardButton className={formatting ? "format-toggle is-on" : "format-toggle"} label="Formatting" aria-pressed={formatting}>
              <FormatGlyph open={formatting} />
            </CardButton>
          )}
          {extras}
          <CardMore />
        </CardPill>}
        {children}
        {after}
        <div className={`frame-edge is-e${grab === "e" ? " is-grab-demo" : ""}`} aria-hidden />
        <div className="frame-edge is-s" aria-hidden />
        <div className="frame-edge is-w" aria-hidden />
        <div className="frame-edge is-sw" aria-hidden />
        <div className={`map-resize${grab === "se" ? " is-grab-demo" : ""}`} data-tip="Resize" />
      </div>
    </div>
  );
}

function TableCard({ forward, wide = 300 }: { forward: boolean; wide?: number }) {
  const rows = [
    ["Rim", "2", "TRUE"],
    ["Hub", "1", "FALSE"],
    ["Bearing", "4", "TRUE"],
  ];
  const types = ["text", "number", "checkbox"];
  return (
    <div className="table-anchor carrier-demo-table" style={{ width: wide }}>
      <div className={forward ? "table-card ctx-active" : "table-card"}>
        <CardBar kind="table" title="Parts" data-far-name={FLOWFORM ? "Parts" : undefined} />
        {forward && <CardPill full={<CardButton label="Open as a sheet"><ExpandGlyph /></CardButton>}>
          <CardButton label="Formatting"><FormatGlyph open={false} /></CardButton>
          <CardMore />
        </CardPill>}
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
        <div className="map-resize table-resize" />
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
      cardClass={`panel-card kind-chat${bare ? " is-bare ctx-active" : ""}`}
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
    <>
      <div className="adapt-row" data-card-chrome>
        <div className="oncall-cell">
          <Card name="Rim drive" cardClass="note-card">
            <Note />
          </Card>
          <div className="effect-label">The first line stays put. Select the note to show the corner tools.</div>
        </div>
        <div className="oncall-cell" data-carrier-demo>
          <Card name="Rim drive" cardClass="note-card ctx-active">
            <Note />
          </Card>
          <div className="effect-label">Formatting, full screen and More sit at the lower right. The corner stays free to resize.</div>
        </div>
        <div className="oncall-cell" data-picked-bare>
          <Card name="Rim drive" cardClass="note-card is-bare ctx-active">
            <Note />
          </Card>
          <div className="effect-label">Select a transparent note to use its tools. More lets you restore the background.</div>
        </div>
        <div className="oncall-cell">
          <Card name="Rim drive" cardClass="note-card ctx-active">
            <Note scrolling />
          </Card>
          <div className="effect-label">The author stays beside the title while the text scrolls.</div>
        </div>
        <div className="oncall-cell" data-carrier-grab="side">
          <Card name="Rim drive" state="is-resizing" cardClass="note-card" grab="e">
            <Note />
          </Card>
          <div className="effect-label">Resizing from the side. A pale blue rim follows the edge.</div>
        </div>
        <div className="oncall-cell" data-carrier-grab="corner">
          <Card name="Rim drive" state="is-resizing" cardClass="note-card" grab="se">
            <Note />
          </Card>
          <div className="effect-label">Resizing from the corner. Release to clear the rim.</div>
        </div>
        <div className="oncall-cell" data-carrier-table="rest">
          <TableCard forward={false} />
          <div className="effect-label">The table keeps its name visible above the cells.</div>
        </div>
        <div className="oncall-cell" data-carrier-table="forward">
          <TableCard forward />
          <div className="effect-label">Select a table to format cells or open the sheet.</div>
        </div>
        {/* drawn small (2026-12-18, lib/farDetail.ts): a section under half size draws its cards as their shape */}
        <div className="oncall-cell" data-far-demo>
          <div style={{ width: 300, height: 190, overflow: "hidden" }}>
            <div data-far="1" data-far-k={12} className="small-cards" style={{ width: 700, transform: "scale(0.43)" }}>
              <TableCard forward={false} wide={340} />
              <div className="small-stack">
                <div className="small-card frame-card note-card">
                  <Note />
                </div>
                <div className="small-card is-named frame-card panel-card kind-connector">
                  <div className="frame-body panel-body">
                    <div ref={inkWords} className="panel-inner">
                      <p>Live · 3 stations · checked 12 s ago</p>
                      <p>Open alerts: 2</p>
                    </div>
                  </div>
                  {FLOWFORM && <span className="far-name" aria-hidden>FactoryForm</span>}
                </div>
              </div>
            </div>
          </div>
          <div className="effect-label">{FLOWFORM ? "Drawn under half size, a section's cards are their shape: a table's and a panel's name at a size that reads over its top edge, cells, a note's lines and a panel's words as bars their own length, headings kept. Nothing moves when the words come back." : "Drawn under half size, a card is the same card, smaller: its name row keeps its place and its size on the card, with nothing laid over it, and its words are drawn by their size on screen (below). The section's name is the one that stays large enough to read."}</div>
        </div>
        <SettleDemo table={<TableCard forward={false} wide={340} />} note={<Note />} />
        <div className="oncall-cell is-writing-demo">
          <Card
            name="Rim drive"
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
          <div className="effect-label">Select a chat card to see its controls. The conversation stays in place.</div>
        </div>
        <div className="oncall-cell is-chat-demo">
          <ChatCard bare />
          <div className="effect-label">The chat is transparent. The composer keeps its background.</div>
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
      {!FLOWFORM && <InkDemo table={<TableCard forward={false} wide={340} />} note={<Note />} />}
    </>
  );
}
