/**
 * The figure a sign-in code draws: eight stars, one for each character, joined in order. The app draws it beside
 * its code and the browser's page draws it beside the same code, so a person can see at a glance that the two
 * belong together. It is read from the code alone and says nothing the code doesn't: the letters stay on both
 * screens and are what a person checks.
 *
 * Each character has a place of its own (27 characters, nine angles on three rings), so two codes never share a
 * figure. `apps/chatserver/src/signin_page.rs` draws the same one; `apps/chatserver/tests/signin-figure.json` holds both to it.
 */

/** no 0/O, 1/I/L, 5/S or 2/Z to mix up when a code is read off one screen and checked on another */
export const SIGN_IN_ALPHABET = "ABCDEFGHJKMNPQRTUVWXY346789";

export interface Star {
  x: number;
  y: number;
}

/** the code's stars in a box from -100 to 100, to a tenth */
export function signInFigure(code: string): Star[] {
  return [...code]
    .map((c) => SIGN_IN_ALPHABET.indexOf(c))
    .filter((i) => i >= 0)
    .slice(0, 8)
    .map((i, at) => {
      const turn = ((at * 45 - 90 + ((i % 9) - 4) * 4) * Math.PI) / 180;
      const out = 26 + Math.floor(i / 9) * 17;
      const tenth = (n: number) => Math.round(n * 10) / 10 + 0;
      return { x: tenth(Math.cos(turn) * out), y: tenth(Math.sin(turn) * out) };
    });
}

/** the figure as an SVG path, closed */
export const figurePath = (stars: Star[]) => (stars.length ? `M${stars.map((s) => `${s.x} ${s.y}`).join("L")}Z` : "");
