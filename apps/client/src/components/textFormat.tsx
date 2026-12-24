/**
 * A Text's formatting (2026-12-20, Josh: "there should be more formatting options as well, i.e. making lists, changing
 * the font and color, that should be in a format button along with the text context menu"): what the Format menu in
 * its corner names (TextView.tsx FormatRows), and the same choices as lines of its right-click menu (cardMenu.ts).
 */
import { MARK_TONES, type MarkTone, type TextFont, type TextList, type TextVoice } from "@foundation/protocol";
import { setTextLook, type NoteMeta } from "../state/store";
import type { MenuItem } from "./menuLayout";

/** the faces, as the Format menu names them: the display face first (it is the one a Text starts in) */
export const FONT_LABEL: [TextFont | null, string][] = [
  [null, "Display"],
  ["sans", "Sans"],
  ["serif", "Serif"],
  ["mono", "Mono"],
];
/** the voices, as the Format menu names them: bold first (it is the one a Text starts in) */
export const VOICE_LABEL: [TextVoice | null, string][] = [
  [null, "Bold"],
  ["display", "Light"],
  ["body", "Body"],
  ["quiet", "Quiet"],
];
/** the colours, as the Format menu names them (the marks' tones: format-bar.css) */
export const INK_LABEL: Record<MarkTone, string> = { good: "Green", warn: "Amber", bad: "Red", info: "Blue", violet: "Violet" };
export const LIST_LABEL: [TextList | null, string, string][] = [
  [null, "None", "—"],
  ["bullet", "Bullets", "•"],
  ["number", "Numbers", "1."],
];

/** the right-click menu's lines for a Text: its face as words, then its list and its colour as small buttons */
export function textFormatItems(note: NoteMeta): MenuItem[] {
  const fonts: MenuItem[] = FONT_LABEL.map(([f, name]) => ({ row: "text-font", short: name, label: `Font: ${name}`, on: (note.font ?? null) === f, action: () => setTextLook(note.id, { font: f }) }));
  const voices: MenuItem[] = VOICE_LABEL.map(([v, name]) => ({ row: "text-voice", short: name, label: `Voice: ${name}`, on: (note.voice ?? null) === v, action: () => setTextLook(note.id, { voice: v }) }));
  const lists: MenuItem[] = LIST_LABEL.filter(([l]) => l).map(([l, name, glyph]) => ({
    row: "text-look",
    short: glyph,
    label: note.list === l ? `${name}: take the list away` : `List: ${name.toLowerCase()}`,
    on: note.list === l,
    action: () => setTextLook(note.id, { list: note.list === l ? null : l }),
  }));
  const inks: MenuItem[] = [null, ...MARK_TONES].map((t, i) => ({
    row: "text-look",
    gap: i === 0,
    glyph: <span className={"fmt-swatch " + (t ? "is-ink" : "is-none")} data-tone={t ?? undefined} />,
    label: `Colour: ${t ? INK_LABEL[t] : "Ink"}`,
    on: (note.ink ?? null) === t,
    action: () => setTextLook(note.id, { ink: t }),
  }));
  return [{ heading: "Format" }, ...fonts, ...voices, ...lists, ...inks];
}
