/**
 * A section's head at rest and pressed (2026-12-27, Josh: "maybe don't really show anything but the title of the section
 * until rolling over the section", and of its menu "two rows … into a more ribbon like interface"): SectionView's and
 * SectionTools' own classes, held still, with the council and what flows through the section given rather than read.
 */
import type { ReactNode } from "react";
import { SectionCouncilView } from "../characters/SectionCouncilChip";
import { RibbonFace } from "../components/RibbonFace";
import { ArchiveGlyph, SectionToolsGlyph, TrashGlyph } from "../components/SectionTools";
import { FitGlyph, LaySwitch, LayoutGlyph } from "../components/SectionView";
import { headHeight } from "../lib/sectionHead";
import s from "./panel-demos.module.css";
import { SectionFlowsView, type SectionFlow } from "../neuron/SectionFlows";
import { MicGlyph, TimeGlyph } from "../shell/glyphs";
import { SECTION_HEADER } from "../state/store";

const lane = (id: string, type: string, name: string) => ({ id, type, outer: { name } }) as SectionFlow["into"][number];
const WIRED: SectionFlow = { into: [lane("1", "rows", "Parts"), lane("2", "rows", "Stock"), lane("3", "text", "Brief")], out: [lane("4", "rows", "Spend")], inside: 2 };
const BARE: SectionFlow = { into: [], out: [], inside: 0 };
const CREW = ["Zephyr", "Tern", "Wren", "Iris"];

const NAME_ROW = { height: SECTION_HEADER };
const t = (glyph: ReactNode, word: string) => <span className="sec-tool"><RibbonFace glyph={glyph} word={word} /></span>;

function Head({ name, w, h = 400, pressed, named, crew = [], working = 0, flow = BARE }: { name: string; w: number; h?: number; pressed?: boolean; named?: boolean; crew?: string[]; working?: number; flow?: SectionFlow }) {
  const size = { width: w, height: pressed ? 220 : 120, ["--sec-head" as string]: `${headHeight(h)}px` };
  return (
    <div className={`section-card oncall-static oncall-section has-quiet-head${pressed ? " is-chrome-open has-ribbon" : ""}`} style={size} data-chrome={pressed ? "open" : "rest"}>
      <div className="section-header" style={NAME_ROW}>
        <span className="section-name">{name}</span>
        <span className="section-coords">B1</span>
        <span className="section-count">6</span>
        <div className="sec-face-tools">
          <LaySwitch mode="grid" onPick={() => {}} />
          <span className={`sec-face-btn sec-menu${pressed ? " is-on" : ""}`}><SectionToolsGlyph /></span>
        </div>
      </div>
      {pressed && (
        <div className="section-head">
          <div className={`section-tools is-ribbon${named ? " has-words" : ""}`}>
            <div className="sec-group sec-meta">
              <span className="section-rest">
                <SectionCouncilView names={crew} working={working} on={false} tip={`Council of ${name}`} />
                <SectionFlowsView name={name} flow={flow} />
              </span>
            </div>
            <div className="sec-group sec-add">{t("⊞", "Table")}{t("◍", "Map")}{t("¶", "Note")}{t("T", "Text")}{t(<MicGlyph size={14} />, "Voice")}{t("⇪", "File")}</div>
            <div className="sec-group sec-shape">
              <div className="sec-layout">
                <span className="sec-tool sec-layout-more"><LayoutGlyph /></span>
                <div className="sec-layout-items">{t("◫", "Columns")}{t("⬓", "Rows")}{t(<FitGlyph />, "Fit")}{t("▦", "Own grid")}</div>
              </div>
              {t(<TimeGlyph size={14} />, "Timeline")}
            </div>
            <div className="sec-group sec-ends">
              <span className="sec-word sec-archive"><ArchiveGlyph />Archive</span>
              <span className="sec-word sec-delete"><TrashGlyph />Delete</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SectionHeadDemo() {
  return (
    <>
      <div className="oncall-cell" data-design-section-rest>
        <Head name="Machining and fixtures" w={800} />
        <div className="effect-label">At rest a section is its name. Point anywhere on it and its place, its count, its mode and its menu come in; point at the top row and the line under it does too. On a touch screen they are always there</div>
      </div>
      <div className="oncall-cell" data-design-section-ribbon>
        {/* as wide as its names need, a little smaller to stand on this page */}
        <div className={s.wideHead}>
          <Head name="Machining and fixtures" w={1220} pressed named crew={CREW} flow={WIRED} />
        </div>
        <div className="effect-label">Its menu, pressed: a ribbon of two rows. The council, by its agents' faces; what flows in and out, a lane for each wire in that wire's colour (point at it and they run); what you add; its shape; Archive over Delete. It comes out over 350 ms</div>
      </div>
      <div className="oncall-cell">
        <Head name="Machining and fixtures" w={860} pressed crew={CREW} working={2} flow={WIRED} />
        <div className="effect-label">The tools’ names give way first, all together, once one wouldn’t fit; each is in its tip</div>
      </div>
      <div className="oncall-cell">
        <Head name="Costs" w={820} pressed />
        <div className="effect-label">Nobody on the council and nothing wired: each tile says so, and is still the way in</div>
      </div>
      <div className="oncall-cell">
        <Head name="Costs" w={560} pressed crew={CREW} flow={WIRED} />
        <div className="effect-label">Under 760 the two tiles are two lines and its shape folds to one press; under 440 every word goes. A section under 380 px tall keeps the one line below</div>
      </div>
    </>
  );
}
