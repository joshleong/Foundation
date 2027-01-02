/** Which fonts this computer has, told without asking it for a list: a font that is there sets words to a width of its own. */

/** the app's own face, which a text that names no font is set in */
export const OWN_FACE = "Hanken Grotesk";

/** what is worth looking for: what comes with a Mac, with Windows, and what design files name most */
const LIKELY = [
  "Inter", "Roboto", "Open Sans", "Lato", "Montserrat", "Poppins", "Work Sans", "DM Sans", "DM Mono", "IBM Plex Sans", "IBM Plex Mono", "Source Sans 3", "Nunito", "Raleway", "Manrope", "Space Grotesk", "Space Mono", "Playfair Display", "Lufga", "Satoshi", "Oswald", "Bebas Neue", "Barlow", "Rubik", "Figtree", "Geist", "JetBrains Mono", "Roboto Mono", "Merriweather", "Lora",
  "Helvetica Neue", "Helvetica", "Arial", "Arial Narrow", "Arial Black", "Avenir", "Avenir Next", "Avenir Next Condensed", "Futura", "Gill Sans", "Optima", "Verdana", "Tahoma", "Trebuchet MS", "Geneva", "Lucida Grande", "Impact", "Phosphate", "DIN Alternate", "DIN Condensed", "Copperplate", "Chalkboard SE", "Noteworthy", "Marker Felt", "American Typewriter",
  "Georgia", "Times New Roman", "Palatino", "Baskerville", "Didot", "Bodoni 72", "Hoefler Text", "Cochin", "Charter", "Iowan Old Style", "Rockwell", "Superclarendon",
  "Menlo", "Monaco", "Courier New", "Andale Mono", "SF Pro", "SF Mono", "New York",
  "Segoe UI", "Segoe UI Variable", "Calibri", "Cambria", "Candara", "Consolas", "Constantia", "Corbel", "Franklin Gothic Medium", "Bahnschrift", "Century Gothic", "Garamond", "Book Antiqua", "Cascadia Code", "Cascadia Mono", "Aptos", "Sitka Text",
];

let ctx: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, boolean>();
export function hasFont(name: string): boolean {
  if (name === OWN_FACE) return true;
  const was = known.get(name);
  if (was !== undefined) return was;
  if (ctx === undefined) ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!ctx) return true;
  const wide = (stack: string) => ((ctx!.font = `72px ${stack}`), ctx!.measureText("mwiIQ0gßΩ&@8").width);
  const is = ["monospace", "serif"].some((other) => wide(`"${name}", ${other}`) !== wide(other));
  known.set(name, is);
  return is;
}

let found: string[] | undefined;
export const likelyFonts = () => (found ??= LIKELY.filter(hasFont).sort((a, b) => a.localeCompare(b)));

type Local = { queryLocalFonts?: () => Promise<Array<{ family: string }>> };
/** every font, when the browser can say and the person lets it: only ever asked for by a press */
export const canListFonts = () => typeof window !== "undefined" && "queryLocalFonts" in window;
export async function everyFont(): Promise<string[]> {
  const list = await (window as unknown as Local).queryLocalFonts!();
  const names = [...new Set(list.map((f) => f.family))].filter((n) => !n.startsWith(".")).sort((a, b) => a.localeCompare(b));
  for (const n of names) known.set(n, true);
  return (found = names);
}
