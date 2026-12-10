/**
 * Foundation's look, handed to T3's page (2026-12-09, Josh: "T3 really needs to be styled to foundation depending on
 * whether it is showing up on the Today page or during the Grid view").
 *
 * T3 0.1 draws every surface from one theme of colour roles (its `themePalette`: canvas, chrome, surface, text,
 * sidebar, terminal …). The server puts a small script in Foundation's own T3 page (apps/server/src/t3look.ts) that
 * takes a theme from the frame and makes it T3's chosen one. This file makes that theme from Foundation's tokens as
 * they resolve where the frame sits, so it is right in each place without a table per place:
 *
 *  - on a grid (paper, day, night) the tokens are opaque: T3's canvas is the paper, its cards the white face, its
 *    rows the carrier, its focus the one blue;
 *  - over Today (`room`) the floor's tokens are white at a few percent over the picture: each is laid over the room's
 *    shade, so T3 reads as the same dark glass the panes around it are, with white ink.
 *
 * `t3Palette` is pure (tokens in, roles out) and tested; `readLook` reads the tokens off an element in the page.
 */

export type Rgba = readonly [number, number, number, number];

/** the Foundation tokens a T3 theme is made of (packages/ui/src/tokens.css) */
export const LOOK_TOKENS = [
  "--color-void",
  "--color-abyss",
  "--color-panel",
  "--color-raise",
  "--color-carrier",
  "--color-line",
  "--color-line-strong",
  "--color-frost",
  "--color-mist",
  "--color-dim",
  "--color-pulse",
  "--color-pulse-dim",
  "--color-on-fill",
  "--color-ok",
  "--color-warn",
  "--color-bad",
  "--color-room-shade",
] as const;
export type LookToken = (typeof LOOK_TOKENS)[number];

/** what the frame hands T3's page (t3look.ts reads the same shape) */
export interface T3Look {
  appearance: "light" | "dark";
  colors: Record<string, string>;
  place: "today" | "grid";
  side?: "folded" | "open";
}

/** the frame's `name` starts with this (apps/server/src/t3look.ts T3_LOOK_NAME) */
export const T3_LOOK_NAME = "foundation-t3:";

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const hex = ([r, g, b]: Rgba) => `#${[r, g, b].map((n) => clamp(n).toString(16).padStart(2, "0")).join("")}`;

/** `a` laid over `b` (the result is opaque) */
export function over(a: Rgba, b: Rgba): Rgba {
  const t = a[3];
  return [a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t), 1];
}

/** `a` at `t` mixed into `b` */
export const mix = (a: Rgba, t: number, b: Rgba): Rgba => over([a[0], a[1], a[2], t], b);

/** relative luminance, 0..1 */
export function luminance([r, g, b]: Rgba): number {
  const c = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}

/** a computed CSS colour (`rgb()`, `rgba()`, `color(srgb …)`, `#rgb[a]`) as 0–255 channels and an alpha; null if it isn't one */
export function parseColor(s: string): Rgba | null {
  const v = s.trim().toLowerCase();
  if (v === "transparent") return [0, 0, 0, 0];
  let m = v.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    const h = m[1];
    const full = h.length <= 4 ? [...h].map((c) => c + c).join("") : h;
    if (full.length !== 6 && full.length !== 8) return null;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), full.length === 8 ? n(6) / 255 : 1];
  }
  m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (m) return [+m[1], +m[2], +m[3], alpha(m[4])];
  m = v.match(/^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/);
  if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255, alpha(m[4])];
  return null;
}
const alpha = (s: string | undefined) => (s === undefined ? 1 : s.endsWith("%") ? parseFloat(s) / 100 : parseFloat(s));

/**
 * A T3 theme from Foundation's tokens. `place` says what translucent tokens sit on: the room's shade over Today, the
 * paper on a grid (whose tokens are opaque anyway).
 */
export function t3Palette(tokens: Record<LookToken, Rgba>, place: "today" | "grid"): Omit<T3Look, "side"> {
  const shade: Rgba = [...tokens["--color-room-shade"].slice(0, 3), 1] as unknown as Rgba;
  const base = place === "today" ? shade : over(tokens["--color-void"], [255, 255, 255, 1]);
  const t = (k: LookToken) => over(tokens[k], base);
  const canvas = t("--color-void");
  const dark = luminance(canvas) < 0.4;
  // over Today the floor's surfaces are a few percent of white: T3's need a step more to read as layers
  const lift = (k: LookToken, extra: number) => (place === "today" ? mix([255, 255, 255, 1], extra, t(k)) : t(k));
  const raise = lift("--color-raise", 0.02);
  const panel = lift("--color-panel", 0.0);
  const carrier = place === "today" ? mix([255, 255, 255, 1], 0.1, canvas) : t("--color-carrier");
  const ink = t("--color-frost");
  const soft = t("--color-mist");
  const faint = t("--color-dim");
  const line = t("--color-line");
  const strong = t("--color-line-strong");
  // the one blue: over Today the room's focus is white, which can't fill a button under white words, so T3 keeps the day's blue there
  const blue = place === "today" ? ([47, 92, 214, 1] as Rgba) : t("--color-pulse");
  const onBlue = place === "today" ? ([255, 255, 255, 1] as Rgba) : t("--color-on-fill");
  const ok = t("--color-ok");
  const warn = t("--color-warn");
  const bad = t("--color-bad");
  const surfaceOf = (c: Rgba) => mix(c, dark ? 0.2 : 0.1, raise);
  const roles: Record<string, Rgba> = {
    canvas,
    chrome: canvas,
    toolbar: canvas,
    toolbarForeground: ink,
    toolbarBorder: line,
    toolbarControl: raise,
    toolbarControlForeground: ink,
    toolbarControlHover: carrier,
    surface: raise,
    surfaceRaised: place === "today" ? raise : t("--color-abyss"),
    surfaceOverlay: place === "today" ? mix([255, 255, 255, 1], 0.08, shade) : raise,
    text: ink,
    textMuted: soft,
    border: line,
    input: strong,
    focus: blue,
    accent: blue,
    accentForeground: onBlue,
    secondary: panel,
    secondaryForeground: ink,
    muted: panel,
    mutedForeground: soft,
    placeholder: faint,
    secondaryLabel: faint,
    iconMuted: faint,
    error: bad,
    errorForeground: dark ? mix([255, 255, 255, 1], 0.35, bad) : mix([0, 0, 0, 1], 0.25, bad),
    errorSurface: surfaceOf(bad),
    warning: warn,
    warningForeground: dark ? mix([255, 255, 255, 1], 0.35, warn) : mix([0, 0, 0, 1], 0.35, warn),
    warningSurface: surfaceOf(warn),
    update: blue,
    updateForeground: dark ? mix([255, 255, 255, 1], 0.4, blue) : blue,
    updateSurface: surfaceOf(blue),
    accentSurface: carrier,
    accentSurfaceForeground: ink,
    // a person's own message: the carrier, as a card's chrome is; the agent's words stand on the canvas
    messageSurface: carrier,
    messageForeground: ink,
    messageAction: blue,
    messageActionForeground: onBlue,
    messageActionHover: mix([255, 255, 255, 1], 0.12, blue),
    codeBackground: place === "today" ? mix([0, 0, 0, 1], 0.25, canvas) : t("--color-abyss"),
    codeForeground: ink,
    searchMatchBackground: mix(warn, dark ? 0.45 : 0.35, raise),
    searchMatchForeground: ink,
    searchMatchActiveBackground: warn,
    searchMatchActiveForeground: [20, 17, 12, 1],
    // the side menu is drawn on the floor in Foundation: T3's is too
    sidebar: canvas,
    sidebarForeground: ink,
    sidebarMutedForeground: faint,
    sidebarControlSurface: carrier,
    sidebarRowHover: carrier,
    sidebarRowActive: raise,
    sidebarRowSelected: place === "today" ? mix([255, 255, 255, 1], 0.14, canvas) : raise,
    sidebarBorder: line,
    terminalBackground: place === "today" ? mix([0, 0, 0, 1], 0.25, canvas) : t("--color-abyss"),
    terminalForeground: ink,
    terminalCursor: place === "today" ? ink : blue,
    terminalSelection: mix(place === "today" ? ([255, 255, 255, 1] as Rgba) : blue, 0.22, canvas),
    terminalScrollbar: strong,
    terminalScrollbarHover: faint,
  };
  // ok is not a T3 role; kept here so a change to the token list shows up in the test
  void ok;
  const colors: Record<string, string> = {};
  for (const [k, v] of Object.entries(roles)) colors[k] = hex(v);
  return { appearance: dark ? "dark" : "light", colors, place };
}

/** the tokens as they resolve at `el` (a probe inside it, so a themed scope such as the room's is honoured) */
export function readTokens(el: Element): Record<LookToken, Rgba> {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:0;height:0";
  el.appendChild(probe);
  const out = {} as Record<LookToken, Rgba>;
  try {
    for (const k of LOOK_TOKENS) {
      probe.style.color = `var(${k})`;
      out[k] = parseColor(getComputedStyle(probe).color) ?? [128, 128, 128, 1];
    }
  } finally {
    probe.remove();
  }
  return out;
}

/** where a T3 frame is: over Today when the shell wears the room, else a grid (paper, day or night) */
export function placeOf(root: HTMLElement = document.documentElement): "today" | "grid" {
  return root.getAttribute("data-theme") === "room" ? "today" : "grid";
}

/** the look for a T3 frame inside `el` */
export function readLook(el: Element, side?: T3Look["side"]): T3Look {
  return { ...t3Palette(readTokens(el), placeOf()), ...(side ? { side } : {}) };
}

/** the frame's `name`: the look, read by T3's page before it draws */
export const lookName = (look: T3Look) => `${T3_LOOK_NAME}${JSON.stringify(look)}`;
