/** The capture clipboard's own marks, drawn like the top bar's (shell/glyphs.tsx): 16 px, one weight. */
const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
type P = { size?: number };
const G = ({ size = 16, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden {...S}>
    {children}
  </svg>
);

/** the tool itself: a reticle's corners around a held clip */
export const CaptureGlyph = (p: P) => (
  <G {...p}>
    <path d="M2.5 5.4V3.6c0-.6.5-1.1 1.1-1.1h1.8M10.6 2.5h1.8c.6 0 1.1.5 1.1 1.1v1.8M13.5 10.6v1.8c0 .6-.5 1.1-1.1 1.1h-1.8M5.4 13.5H3.6c-.6 0-1.1-.5-1.1-1.1v-1.8" />
    <rect x="5.6" y="5.6" width="4.8" height="4.8" rx="1" />
  </G>
);
export const RegionGlyph = (p: P) => (
  <G {...p}>
    <path d="M2.5 5V3.5c0-.6.4-1 1-1H5M11 2.5h1.5c.6 0 1 .4 1 1V5M13.5 11v1.5c0 .6-.4 1-1 1H11M5 13.5H3.5c-.6 0-1-.4-1-1V11M8 6v4M6 8h4" />
  </G>
);
export const WindowGlyph = (p: P) => (
  <G {...p}>
    <rect x="2.2" y="3" width="11.6" height="10" rx="1.6" />
    <path d="M2.2 6h11.6M4.4 4.5h.01M6.2 4.5h.01" />
  </G>
);
export const ScreenGlyph = (p: P) => (
  <G {...p}>
    <rect x="1.8" y="2.6" width="12.4" height="8.4" rx="1.4" />
    <path d="M5.6 13.6h4.800M8 11v2.6" />
  </G>
);
export const VideoGlyph = (p: P) => (
  <G {...p}>
    <rect x="1.8" y="4" width="8.6" height="8" rx="1.6" />
    <path d="M10.4 7.2l3.8-2v5.600l-3.8-2" />
  </G>
);
export const ArrowGlyph = (p: P) => (
  <G {...p}>
    <path d="M3.2 12.8 12.6 3.4M7.4 3.2h5.400v5.4" />
  </G>
);
export const BoxGlyph = (p: P) => (
  <G {...p}>
    <rect x="2.6" y="3.6" width="10.8" height="8.8" rx="1" />
  </G>
);
export const TextGlyph = (p: P) => (
  <G {...p}>
    <path d="M3.4 4.6V3.4h9.200v1.200M8 3.4v9.200M6.2 12.600h3.6" />
  </G>
);
export const UndoGlyph = (p: P) => (
  <G {...p}>
    <path d="M5.4 3.2 2.6 6l2.8 2.800M2.8 6h6.400a3.6 3.6 0 0 1 0 7.200H6.4" />
  </G>
);
export const BackGlyph = (p: P) => (
  <G {...p}>
    <path d="M9.8 3.4 5.2 8l4.6 4.6" />
  </G>
);
export const FolderGlyph = (p: P) => (
  <G {...p}>
    <path d="M2.2 4.600c0-.7.5-1.2 1.2-1.200h2.700l1.3 1.500h5.200c.7 0 1.2.5 1.2 1.200v5.500c0 .7-.5 1.2-1.2 1.200H3.400c-.7 0-1.2-.5-1.2-1.200z" />
  </G>
);
