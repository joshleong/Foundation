/**
 * A model's facts belong to its viewer. The file actions, cut and pen share one row
 * with this device's view and paper choices. An active tool uses the whole row.
 */
import { useState, type ReactNode } from "react";
import { toast } from "../state/ui";
import { CadSlider } from "./CadSlider";
import { CadPaperPicker, type PaperChoice } from "./CadPaper";
import { CAD_NOTE_INKS, type CadNoteInk } from "@foundation/protocol";
import type { PanelMeta } from "../state/store";
import { AXES, facing, type Axis } from "./camera";
import { CUT_MAX, CUT_MIN, clampCut, cutFacing, type Cut } from "./section";
import { CAD_LOOKS, countText, lengthText, setCadLook, sizeText, usualUp, useCadLook, type CadFacts, type CadLook } from "./look";
import { FLOWFORM } from "../backend/line";
import { cadView, pullTo, setCadHand, setCadView, useCadHand, useCadView, type CadTool } from "./view";
import { useCadRules, type CadRules } from "./rules";
import { useCadNotes, useCanDraw, writersOf } from "./notes";
import { feedWords } from "./feedWords";
import { isFed, useFeed, type FedPanel } from "./CadFeedStrip";
import { keys } from "../lib/keys";

/** a fact: an icon and a few characters, the whole of it in its tip */
export function Pill({ icon, tip, children, className, data }: { icon?: ReactNode; tip?: string; children: ReactNode; className?: string; data?: string }) {
  return (
    <span className={`tray-pill${className ? ` ${className}` : ""}`} data-tip={tip} data-tray-fact={data}>
      {icon}
      {children}
    </span>
  );
}

/** a tool: an icon, its name in its tip, and beside it when the tray is wide enough (`name`) */
export function TrayTool({ icon, name, tip, on, act, onClick, className, children }: { icon: ReactNode; name?: string; tip: string; on?: boolean; act?: string; onClick?(): void; className?: string; children?: ReactNode }) {
  return (
    <button type="button" className={`tray-tool${className ? ` ${className}` : ""}`} aria-label={name ?? tip} aria-pressed={on} data-tip={tip} data-cad-act={act} onClick={onClick}>
      {icon}
      {name && <b>{name}</b>}
      {children}
    </button>
  );
}

export function CadDetails({ panel, ext, facts, rules }: { panel: PanelMeta; ext: string; facts: CadFacts | null; rules?: CadRules | null }) {
  const size = facts && sizeText(facts);
  return (
    <div className="cad-details cad-over" data-tray-facts>
      <Pill icon={<PartGlyph />} tip={`${ext} model`} data="kind">{ext}</Pill>
      {facts && (
        <>
          <Pill tip={`Size along X, Y and Z · ${size}${facts.units === "mm" ? "" : " · the file doesn't say its unit"}`} data="size" className={size && size.length > 18 ? "is-size is-long" : "is-size"}>
            <span className="cad-lengths">
              <i className="is-x">{lengthText(facts.size.x)}</i> × <i className="is-y">{lengthText(facts.size.y)}</i> × <i className="is-z">{lengthText(facts.size.z)}</i>
              {facts.units === "mm" && <em>mm</em>}
            </span>
          </Pill>
          <Pill icon={<MeshGlyph />} tip={`${facts.triangles.toLocaleString()} triangles`} data="triangles">
            {countText(facts.triangles)}
          </Pill>
        </>
      )}
      {isFed(panel) && <FeedPill panel={panel} />}
      {rules && <RulesPill card={panel.id} rules={rules} />}
    </div>
  );
}

/** what the checklists that name this model say of it, in a word; a press puts it on the parts, and takes it off */
export function RulesPill({ card, rules }: { card: string; rules: CadRules }) {
  const on = useCadView(card, "rules");
  const n = { fail: 0, open: 0, pass: 0 };
  for (const p of rules.lit.values()) n[p.tone]++;
  const all = n.fail + n.open + n.pass;
  const word = n.fail ? `${n.fail} ${n.fail === 1 ? "part fails" : "parts fail"}` : n.open ? `${n.open} not read yet` : all ? `All ${all} pass` : "No rows yet";
  return (
    <button
      type="button"
      className="cad-rules"
      aria-pressed={on}
      data-tone={n.fail ? "fail" : n.open ? "open" : all ? "pass" : undefined}
      data-cad-rules={word}
      data-tip={`${rules.from.join(", ")}: ${n.fail} ${n.fail === 1 ? "fails" : "fail"}, ${n.open} not read yet, ${n.pass} ${n.pass === 1 ? "passes" : "pass"}. Press to ${on ? "take it off" : "see it on"} the parts`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => setCadView(card, on ? { rules: false } : { rules: true, labels: true })}
    >
      <i aria-hidden />
      {word}
    </button>
  );
}

/** the part's specs as a sheet on it, in full screen, where there is room to say them whole */
export function CadSpecSheet({ ext, feed, facts, look, up }: { ext: string; feed: PanelMeta["feed"]; facts: CadFacts; look: CadLook; up: string }) {
  const u = facts.units === "mm" ? " mm" : "";
  const row = (k: string, v: ReactNode, axis?: string) => (
    <div className={axis ? `is-${axis}` : undefined}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
  return (
    <dl className="cad-specs cad-over" aria-label="The part" data-cad-specs>
      {row("Kind", `${ext} model`)}
      {feed && row("From", feed.appName || "An app")}
      {row("X", `${lengthText(facts.size.x)}${u}`, "x")}
      {row("Y", `${lengthText(facts.size.y)}${u}`, "y")}
      {row("Z", `${lengthText(facts.size.z)}${u}`, "z")}
      {facts.units !== "mm" && row("Unit", "as exported")}
      {row("Triangles", facts.triangles.toLocaleString())}
      {row("Drawn as", CAD_LOOKS.find((l) => l.id === look)?.label ?? look)}
      {row("Stands on", `${up[0] === "-" ? "−" : "+"}${up[1].toUpperCase()}`)}
    </dl>
  );
}

/** where its model comes from: the app's name and how the link is, the rest in its tip */
function FeedPill({ panel }: { panel: FedPanel }) {
  const { linked, now } = useFeed(panel);
  const w = feedWords(panel.feed, linked, now);
  const tone = w.tone === "ok" ? " is-ok" : w.tone === "waiting" ? " is-warn" : w.tone === "error" ? " is-bad" : "";
  return (
    <Pill icon={<span className={`f-dot${tone}`} aria-hidden />} tip={[w.source, w.note, w.when].filter(Boolean).join(" · ")} data="feed">
      {panel.feed.appName || "An app"}
    </Pill>
  );
}

/** ask the app for the model again, for who can write, while the wire stands */
export function FeedTool({ panel }: { panel: FedPanel }) {
  const { linked, canRefresh, busy, refresh } = useFeed(panel);
  if (!linked || !canRefresh) return null;
  return <TrayTool className={`cad-feed-refresh${busy ? " is-busy" : ""}`} icon={<RefreshGlyph />} tip={busy ? "Refreshing…" : `Ask ${panel.feed.appName || "the app"} for the model again`} onClick={refresh} />;
}

export function CadLine({ card, name = "Model", facts, paper, children }: { card: string; name?: string; facts?: CadFacts; paper?: PaperChoice; children: ReactNode }) {
  const look = useCadLook(card);
  const hand = useCadHand(card);
  const cut = useCadView(card, "cut");
  const off = useCadView(card, "notesOff");
  const apart = useCadView(card, "apart");
  const hidden = useCadView(card, "hidden");
  const labels = useCadView(card, "labels");
  const notes = useCadNotes(card);
  const canDraw = useCanDraw(card);
  if (hand.open === "cut" && cut && facts) return <CutLine card={card} cut={cut} facts={facts} />;
  if (hand.open === "note" && canDraw) return <NoteLine card={card} />;
  if (hand.open === "parts" && facts) return <PartsLine card={card} name={name} canWrite={canDraw} facts={facts} />;
  if (hand.open === "measure" && facts) return <MeasureLine card={card} facts={facts} />;
  // Foundation Beta keeps the tools it has: its server holds no checklist, subtitle or picture of parts
  const many = !FLOWFORM && (facts?.parts ?? 0) > 1;
  const next = CAD_LOOKS[(CAD_LOOKS.findIndex((l) => l.id === look) + 1) % CAD_LOOKS.length];
  const said = notes.length ? `${notes.length} ${notes.length === 1 ? "note" : "notes"} by ${writersOf(notes)}` : "";

  const pressCut = () => {
    if (!facts) return;
    if (!cut) {
      const { cam, up } = cadView(card);
      const stands = up ?? usualUp(facts.units);
      setCadView(card, { cut: cutFacing(facing(cam, stands)[1] as Axis, cam, stands) });
    }
    setCadHand(card, { open: "cut" });
  };
  return (
    <div className="tray-line tray-tools">
      <TrayTool icon={<CutGlyph />} name="Cut" tip="Cut it open" on={!!cut} act="cut" onClick={pressCut} />
      {canDraw ? (
        <TrayTool
          icon={<PenGlyph />}
          name="Note"
          tip={said ? `Draw on it · ${said}` : "Draw on it"}
          on={hand.open === "note"}
          act="note"
          onClick={() => {
            // what is drawn is drawn on the whole model
            setCadHand(card, { open: hand.open === "note" ? null : "note", motion: null });
            pullTo(card, 0);
            if (off) setCadView(card, { notesOff: false });
          }}
        >
          {notes.length > 0 && <i className="tray-count">{notes.length}</i>}
        </TrayTool>
      ) : (
        notes.length > 0 && (
          <TrayTool icon={<EyeGlyph shut={off} />} name="Notes" tip={`${off ? "Show" : "Hide"} ${said}`} on={!off} act="notes-seen" onClick={() => setCadView(card, { notesOff: !off })}>
            <i className="tray-count">{notes.length}</i>
          </TrayTool>
        )
      )}
      {many && (
        <TrayTool
          icon={<PartsGlyph />}
          name="Parts"
          tip={`${facts!.parts} parts: pull them apart, name them, hide them`}
          on={apart > 0 || hidden.length > 0 || labels}
          act="parts"
          onClick={() => {
            setCadHand(card, { open: "parts" });
            setCadView(card, { labels: true });
          }}
        />
      )}
      {!FLOWFORM && <TrayTool
        className="is-roomy"
        icon={<MeasureGlyph />}
        name="Measure"
        tip="Measure between two points"
        act="measure"
        onClick={() => {
          setCadHand(card, { open: "measure", rule: [], part: null, only: null, motion: null });
          pullTo(card, 0);
        }}
      />}
      {!FLOWFORM && facts?.moves && <TrayTool icon={<PlayGlyph on={hand.motion === "play"} />} name={hand.motion === "play" ? "Pause" : "Play"} tip={hand.motion === "play" ? "Pause it" : "Play the motion in the file"} on={hand.motion === "play"} act="play" onClick={() => (hand.motion !== "play" && setCadView(card, { apart: 0 }), setCadHand(card, { motion: hand.motion === "play" ? null : "play" }))} />}
      <span className="tray-sep" aria-hidden />
      {children}
      <span className="tray-gap" />
      <span className="tray-seg tray-looks" role="radiogroup" aria-label="How the part is drawn">
        {CAD_LOOKS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={look === l.id} aria-label={l.label} data-tip={l.tip} data-cad-look={l.id} onClick={() => setCadLook(card, l.id)}>
            <LookGlyph look={l.id} />
            <b>{l.label}</b>
          </button>
        ))}
      </span>
      <TrayTool className="is-look-next" icon={<LookGlyph look={look} />} tip={`${CAD_LOOKS.find((l) => l.id === look)!.tip}. Press for ${next.label}`} onClick={() => setCadLook(card, next.id)} />
      {paper && <CadPaperPicker {...paper} />}
    </div>
  );
}

/** the parts' line: how far apart they are, their names, what the rules say, the ones put away, and a picture of it all */
function PartsLine({ card, name, canWrite, facts }: { card: string; name: string; canWrite: boolean; facts: CadFacts }) {
  const apart = useCadView(card, "apart");
  const labels = useCadView(card, "labels");
  const shown = useCadView(card, "rules");
  const hidden = useCadView(card, "hidden");
  const rules = useCadRules(card);
  const [busy, setBusy] = useState(false);
  const snap = async () => {
    setBusy(true);
    try {
      const { takeCadPicture } = await import("./CadPreview");
      const made = await takeCadPicture(card, name);
      toast(made ? "The picture is beside the model: point at a part in it" : "The picture wasn't made: the model isn't drawn here", made ? "ok" : "bad");
    } catch (e) {
      toast(`The picture wasn't made: ${(e as Error).message}`, "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tray-line is-parts" data-cad-parts-line>
      <TrayTool icon={<PartsGlyph />} tip={apart > 0 ? "Put it together" : "Pull it apart"} on={apart > 0} act="apart" onClick={() => pullTo(card, apart > 0 ? 0 : 1)} />
      <CadSlider className="tray-slide" value={apart} onChange={(v) => setCadView(card, { apart: v < 0.01 ? 0 : v })} label="How far apart its parts are" valueText={apart ? `${Math.round(apart * 100)}% apart` : "Together"} tip={apart ? `${Math.round(apart * 100)}% apart` : "Together"} />
      <TrayTool icon={<LabelsGlyph />} name="Names" tip={labels ? "Take the names off" : `Name its ${facts.parts} parts`} on={labels} act="labels" onClick={() => setCadView(card, { labels: !labels })} />
      {rules && <TrayTool icon={<RulesGlyph />} name="Rules" tip={shown ? `Take ${rules.from.join(", ")} off the parts` : `Show ${rules.from.join(", ")} on the parts`} on={shown} act="rules" onClick={() => setCadView(card, { rules: !shown })} />}
      {hidden.length > 0 && (
        <TrayTool icon={<EyeGlyph shut />} tip={`Show the ${hidden.length === 1 ? "part" : `${hidden.length} parts`} put away`} act="show-all" onClick={() => setCadView(card, { hidden: [] })}>
          <i className="tray-count">{hidden.length}</i>
        </TrayTool>
      )}
      {canWrite && <TrayTool className={busy ? "is-busy" : undefined} icon={<PictureGlyph />} tip="A picture of this, put beside it: it knows its parts" act="picture" onClick={() => !busy && void snap()} />}
      <TrayTool className="is-close" icon={<CloseGlyph />} tip="Done" act="parts-off" onClick={() => setCadHand(card, { open: null })} />
    </div>
  );
}

function MeasureLine({ card, facts }: { card: string; facts: CadFacts }) {
  const { rule } = useCadHand(card);
  const u = facts.units === "mm" ? " mm" : "";
  const d = rule.length === 2 ? rule[1].map((v, i) => Math.abs(v - rule[0][i])) : null;
  return (
    <div className="tray-line is-measure" data-cad-measure={rule.length}>
      <MeasureGlyph />
      {d ? (
        <span className="cad-lengths" aria-live="polite">
          <b>{`${lengthText(Math.hypot(...d))}${u}`}</b>
          {AXES.map((a, i) => (
            <i key={a} className={`is-${a}`} data-tip={`Along ${a.toUpperCase()}`}>
              {lengthText(d[i] < Math.hypot(...d) * 1e-4 ? 0 : d[i])}
            </i>
          ))}
        </span>
      ) : (
        <span className="tray-hint" aria-live="polite">{rule.length ? "Press the second point" : "Press two points on the part"}</span>
      )}
      <span className="tray-gap" />
      <TrayTool className="is-close" icon={<CloseGlyph />} tip="Done (Esc)" act="measure-off" onClick={() => setCadHand(card, { open: null, rule: [] })} />
    </div>
  );
}

function CutLine({ card, cut, facts }: { card: string; cut: Cut; facts: CadFacts }) {
  const set = (c: Cut) => setCadView(card, { cut: c });
  const size = facts.size[cut.axis];
  const unit = facts.units === "mm" ? " mm" : "";
  const said = `${lengthText(size * cut.at)}${unit}`;
  return (
    <div className="tray-line is-cut" data-cad-cut={cut.axis}>
      <span className="tray-seg tray-axes" role="radiogroup" aria-label="Cut across">
        {AXES.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            className={`is-${a}`}
            aria-checked={cut.axis === a}
            aria-label={a.toUpperCase()}
            data-tip={`Cut across ${a.toUpperCase()}`}
            onClick={() => {
              const { cam, up } = cadView(card);
              if (a !== cut.axis) set(cutFacing(a, cam, up ?? usualUp(facts.units), cut));
            }}
          >
            {a.toUpperCase()}
          </button>
        ))}
      </span>
      <CadSlider
        className={`tray-slide is-${cut.axis}`}
        value={cut.at}
        min={CUT_MIN}
        max={CUT_MAX}
        keep={cut.flip ? "high" : "low"}
        label={`Where it is cut along ${cut.axis.toUpperCase()}`}
        valueText={`${said} of ${lengthText(size)}${unit}`}
        tip={`${said} of ${lengthText(size)}${unit} · double-click for half`}
        onChange={(v) => set({ ...cut, at: clampCut(v) })}
      />
      <span className="tray-read" data-cad-cut-at>
        {said}
      </span>
      <TrayTool icon={<FlipGlyph />} tip="Keep the other side" act="flip" onClick={() => set({ ...cut, flip: !cut.flip })} />
      <TrayTool icon={<FillGlyph on={cut.fill} />} tip={cut.fill ? "Solid where it is cut: press to look inside" : "Open where it is cut: press to fill it"} on={cut.fill} act="fill" onClick={() => set({ ...cut, fill: !cut.fill })} />
      <TrayTool
        className="is-close"
        icon={<CloseGlyph />}
        tip="Make it whole again"
        act="cut-off"
        onClick={() => {
          setCadView(card, { cut: null });
          setCadHand(card, { open: null });
        }}
      />
    </div>
  );
}

const TOOLS: Array<{ id: CadTool; name: string; glyph: () => ReactNode }> = [
  { id: "pen", name: "Draw", glyph: () => <PenGlyph /> },
  { id: "text", name: "Write at a point", glyph: () => <WordsGlyph /> },
  { id: "move", name: "Move a note: pick it, then drag it or nudge its depth", glyph: () => <MoveGlyph /> },
  { id: "erase", name: "Rub out", glyph: () => <EraseGlyph /> },
  { id: "turn", name: "Turn the part", glyph: () => <TurnGlyph /> },
];
const INK_NAME: Record<CadNoteInk, string> = { rose: "Rose", amber: "Amber", green: "Green", blue: "Blue" };

function NoteLine({ card }: { card: string }) {
  const hand = useCadHand(card);
  const off = useCadView(card, "notesOff");
  return (
    <div className="tray-line is-note" data-cad-pen={hand.tool}>
      <span className="tray-seg" role="radiogroup" aria-label="The pen">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={hand.tool === t.id} aria-label={t.name} data-tip={t.name} data-cad-tool={t.id} onClick={() => setCadHand(card, { tool: t.id })}>
            {t.glyph()}
          </button>
        ))}
      </span>
      <span className="tray-inks" role="radiogroup" aria-label="Ink">
        {CAD_NOTE_INKS.map((c) => (
          <button key={c} type="button" role="radio" className={`is-${c}`} aria-checked={hand.ink === c} aria-label={INK_NAME[c]} data-tip={INK_NAME[c]} data-cad-ink={c} onClick={() => setCadHand(card, { ink: c, tool: hand.tool === "text" ? "text" : "pen" })} />
        ))}
      </span>
      <span className="tray-hint">{keys("mod+Z")} takes back</span>
      <span className="tray-gap" />
      <TrayTool className="is-wide" icon={<EyeGlyph shut={off} />} tip={off ? "Show the notes" : "Hide the notes"} act="notes-seen" onClick={() => setCadView(card, { notesOff: !off })} />
      <TrayTool className="is-close" icon={<CloseGlyph />} tip="Put the pen down (Esc)" act="note-off" onClick={() => setCadHand(card, { open: null })} />
    </div>
  );
}

// ---------- the small drawings ----------

const Glyph = ({ children, className }: { children: ReactNode; className?: string }) => (
  <svg className={`tray-glyph${className ? ` ${className}` : ""}`} viewBox="0 0 16 16" aria-hidden>
    {children}
  </svg>
);
/** a block seen from its corner: its outline, and the three edges that meet at the near corner */
const HULL = "M8 1.9l5.3 3v6.2L8 14.1l-5.3-3V4.9z";
const NEAR = "M2.7 4.9L8 7.9l5.3-3M8 7.9v6.2";

const PartGlyph = () => (
  <Glyph>
    <path d={`${HULL}${NEAR}`} />
  </Glyph>
);
/** the block as each look draws it */
export function LookGlyph({ look }: { look: CadLook }) {
  return (
    <Glyph>
      {(look === "cad" || look === "shaded") && (
        <>
          <path className="is-shade" d="M8 1.9l5.3 3L8 7.9l-5.3-3z" opacity={0.18} />
          <path className="is-shade" d="M8 7.9l5.3-3v6.2L8 14.1z" opacity={0.62} />
          <path className="is-shade" d="M2.7 4.9L8 7.9v6.2l-5.3-3z" opacity={0.38} />
        </>
      )}
      {look === "cad" && <path d={`${HULL}${NEAR}`} />}
      {look === "lines" && <path d={`${HULL}${NEAR}`} />}
      {look === "xray" && (
        <>
          <path d={`${HULL}${NEAR}`} />
          <path d="M2.7 11.1L8 8.1l5.3 3M8 8.1V1.9" strokeDasharray="1.3 1.5" opacity={0.75} />
        </>
      )}
    </Glyph>
  );
}
const MeshGlyph = () => (
  <Glyph>
    <path d="M8 2.2l5.8 10.6H2.2zM5.1 7.5h5.8L8 12.8z" />
  </Glyph>
);
/** the block with its near half lifted off a hatched face */
const CutGlyph = () => (
  <Glyph>
    <path d="M2.4 6.2L6.6 3.8l4.1 2.4v5L6.6 13.6l-4.2-2.4z" />
    <path d="M4 12.1l5-6.9M2.6 9.4l3.2-4.6M6.7 13.2l3.9-5.4" strokeWidth={0.9} opacity={0.8} />
    <path d="M9.4 2.3l4.2 2.4v5" strokeDasharray="1.4 1.5" />
  </Glyph>
);
const PenGlyph = () => (
  <Glyph>
    <path d="M10.6 2.9l2.5 2.5-7.4 7.4-3.1.6.6-3.1zM9.1 4.4l2.5 2.5" />
  </Glyph>
);
const WordsGlyph = () => (
  <Glyph>
    <path d="M3.2 4.6V3.2h9.6v1.4M8 3.2v9.6M6.2 12.8h3.6" />
  </Glyph>
);
const EraseGlyph = () => (
  <Glyph>
    <path d="M6.1 13.1L2.6 9.6a1 1 0 0 1 0-1.4l5.2-5.2a1 1 0 0 1 1.4 0l3.7 3.7a1 1 0 0 1 0 1.4l-5 5zM5.2 5.7l5.1 5.1M6.1 13.1h7.3" />
  </Glyph>
);
/** a ball with the way round it */
const TurnGlyph = () => (
  <Glyph>
    <path d="M13.6 8c0 1.5-2.5 2.7-5.6 2.7S2.4 9.5 2.4 8 4.9 5.3 8 5.3c1 0 2 .1 2.8.4M8 2.4c1.5 0 2.7 2.5 2.7 5.6S9.5 13.6 8 13.6 5.3 11.1 5.3 8 6.5 2.4 8 2.4M9.3 3.9l1.7 1.8-2.3 1.1" />
  </Glyph>
);
const FlipGlyph = () => (
  <Glyph>
    <path d="M8 2.2v11.6" strokeDasharray="1.6 1.6" />
    <path d="M5.6 4.8v6.4L2 11.2z" />
    <path className="is-shade" d="M10.4 4.8v6.4h3.6z" opacity={0.5} />
    <path d="M10.4 4.8v6.4h3.6z" />
  </Glyph>
);
const FillGlyph = ({ on }: { on: boolean }) => (
  <Glyph>
    <rect x={2.6} y={2.6} width={10.8} height={10.8} rx={1} />
    {on ? <path d="M2.9 7.8l4.9-4.9M2.9 12.4l9.5-9.5M7.7 13.2l5.5-5.5" strokeWidth={1} /> : <rect x={5.4} y={5.4} width={5.2} height={5.2} rx={0.5} />}
  </Glyph>
);
/** the block come apart: its lid off its base */
const PartsGlyph = () => (
  <Glyph>
    <path d="M8 1.6l4.8 2.5L8 6.6 3.2 4.1zM3.2 9.2v2.4L8 14.2l4.8-2.6V9.2L8 11.7zM3.2 9.2L8 6.9l4.8 2.3" />
  </Glyph>
);
const MeasureGlyph = () => (
  <Glyph>
    <path d="M2 10.9L10.9 2l3.1 3.1L5.1 14zM4.6 8.3l1.5 1.5M6.6 6.3l1 1M8.6 4.3l1.5 1.5" />
  </Glyph>
);
const PlayGlyph = ({ on }: { on: boolean }) => <Glyph>{on ? <path d="M5.5 3.5v9M10.5 3.5v9" /> : <path d="M5 3.2l7.4 4.8L5 12.8z" />}</Glyph>;
/** a name with a line to what it names */
const LabelsGlyph = () => (
  <Glyph>
    <path d="M2.2 3h6.6v3.6H2.2zM8.8 4.8h2.4l2 5.4" />
    <circle cx={13.2} cy={11.8} r={1.4} />
  </Glyph>
);
const RulesGlyph = () => (
  <Glyph>
    <path d="M2.4 4.2l1.2 1.2 2-2.4M2.4 9.9l1.2 1.2 2-2.4M8 4.6h5.6M8 10.4h5.6" />
  </Glyph>
);
const PictureGlyph = () => (
  <Glyph>
    <path d="M2.2 5h2.6l1-1.7h4.4l1 1.7h2.6v7.6H2.2z" />
    <circle cx={8} cy={8.6} r={2.2} />
  </Glyph>
);
const EyeGlyph = ({ shut }: { shut: boolean }) => (
  <Glyph>
    <path d="M1.8 8S4 3.9 8 3.9 14.2 8 14.2 8 12 12.1 8 12.1 1.8 8 1.8 8z" />
    <circle cx={8} cy={8} r={1.9} />
    {shut && <path d="M2.8 13.2L13.2 2.8" />}
  </Glyph>
);
/** four ways out from a point */
const MoveGlyph = () => (
  <Glyph>
    <path d="M8 2v12M2 8h12M6.2 3.8 8 2l1.8 1.8M6.2 12.2 8 14l1.8-1.8M3.8 6.2 2 8l1.8 1.8M12.2 6.2 14 8l-1.8 1.8" />
  </Glyph>
);
const RefreshGlyph = () => (
  <Glyph>
    <path d="M13 8a5 5 0 1 1-1.5-3.6L13 5.9M13 2.6v3.3H9.7" />
  </Glyph>
);
const CloseGlyph = () => (
  <Glyph>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Glyph>
);
export const DownloadGlyph = () => (
  <Glyph>
    <path d="M8 2.5v7.5M4.8 6.8L8 10l3.2-3.2M3 13h10" />
  </Glyph>
);
export const WireGlyph = () => (
  <Glyph className="is-wire">
    <circle cx={3.4} cy={10.6} r={1.9} />
    <path d="M5.3 10.6c4.2 0 2.2-5.2 6.4-5.2h1.7M11.2 3.2l2.3 2.2-2.3 2.2" />
  </Glyph>
);
export const SparkGlyph = () => (
  <Glyph className="is-agent">
    <path className="is-shade" d="M8 1.75 9.4 6.6l4.85 1.4L9.4 9.4 8 14.25 6.6 9.4 1.75 8 6.6 6.6Z" />
  </Glyph>
);
export const FileGlyph = () => (
  <Glyph>
    <path d="M4 2.2h5l3.2 3.2v8.4H4zM9 2.2v3.2h3.2" />
  </Glyph>
);
export const RowsGlyph = () => (
  <Glyph>
    <path d="M2.5 3.5h11v9h-11zM2.5 6.5h11M2.5 9.5h11M6.2 3.5v9" />
  </Glyph>
);
