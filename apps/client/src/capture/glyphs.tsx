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
/** a part of the screen, being recorded */
export const RecordAreaGlyph = (p: P) => (
  <G {...p}>
    <path d="M2.5 5V3.5c0-.6.4-1 1-1H5M11 2.5h1.5c.6 0 1 .4 1 1V5M13.5 11v1.5c0 .6-.4 1-1 1H11M5 13.5H3.5c-.6 0-1-.4-1-1V11" />
    <circle className="is-recording" cx="8" cy="8" r="2.4" fill="currentColor" stroke="none" />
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

/** there is more under this: two points that face away from each other, and turn to face when it is open (capture.css) */
export const UnfoldGlyph = (p: P) => (
  <G {...p}>
    <path d="M4.8 6.200 8 3l3.200 3.200" />
    <path d="M4.8 9.800 8 13l3.200-3.200" />
  </G>
);
/** put the window away: an arrow to the screen's edge, where it goes */
export const AwayGlyph = (p: P) => (
  <G {...p}>
    <path d="M2.600 8h7.600M7.200 5l3 3-3 3M13.400 3.200v9.600" />
  </G>
);

// ---------- recordings, meetings and what is written about them

export const PauseGlyph = (p: P) => (
  <G {...p}>
    <path d="M5.7 3.4v9.200M10.3 3.4v9.200" />
  </G>
);
/** what the computer plays: a speaker, with its waves */
export const SoundGlyph = (p: P) => (
  <G {...p}>
    <path d="M2.4 6.300h2.200L8 3.600v8.800L4.600 9.700H2.400ZM10.400 6.200a2.600 2.600 0 0 1 0 3.600M12.300 4.400a5.100 5.100 0 0 1 0 7.200" />
  </G>
);
/** a meeting: two people, speaking */
export const MeetingGlyph = (p: P) => (
  <G {...p}>
    <circle cx="5.500" cy="6" r="2.100" />
    <path d="M1.900 13c.300-2.100 1.700-3.300 3.600-3.300s3.300 1.200 3.600 3.300M10.700 3.200a3.300 3.300 0 0 1 0 5.200M12.700 1.800a5.700 5.700 0 0 1 0 8" />
  </G>
);
/** what was said, as lines */
export const WordsGlyph = (p: P) => (
  <G {...p}>
    <path d="M2.600 3.600h10.800M2.600 6.600h7.200M2.600 9.600h10.800M2.600 12.600h5" />
  </G>
);
export const CountGlyph = (p: P) => (
  <G {...p}>
    <circle cx="8" cy="9" r="4.900" />
    <path d="M8 6.400V9l1.700 1.100M6.500 1.800h3" />
  </G>
);
export const NoteGlyph = (p: P) => (
  <G {...p}>
    <path d="M3 3.700c0-.600.500-1.100 1.100-1.100h7.800c.600 0 1.100.500 1.100 1.100v5.500L9.200 13.400H4.100c-.600 0-1.100-.500-1.100-1.100ZM13 9.200H10.300c-.600 0-1.100.500-1.100 1.100v3.100M5.400 5.600h5.200M5.400 8h2.600" />
  </G>
);
export const ActionGlyph = (p: P) => (
  <G {...p}>
    <rect x="2.600" y="2.600" width="10.800" height="10.800" rx="2" />
    <path d="m5.400 8.200 1.800 1.800 3.500-3.900" />
  </G>
);
export const DecisionGlyph = (p: P) => (
  <G {...p}>
    <path d="M3.600 14V2.600M3.600 3.100h8.400l-2 2.700 2 2.700H3.600" />
  </G>
);
export const QuestionGlyph = (p: P) => (
  <G {...p}>
    <circle cx="8" cy="8" r="5.700" />
    <path d="M6.300 6.500a1.750 1.750 0 1 1 2.600 1.500c-.600.300-.9.700-.9 1.300M8 11.300h.01" />
  </G>
);
/** onto a grid: a cell, and what lands in it */
export const ToGridGlyph = (p: P) => (
  <G {...p}>
    <path d="M13.400 8.600v3.300c0 .800-.700 1.500-1.500 1.500H4.100c-.800 0-1.500-.700-1.500-1.500V4.100c0-.800.700-1.500 1.500-1.500h3.300M2.600 8h5.400v5.400M13.200 2.800 9.600 6.400M9.400 3.700v2.900h2.900" />
  </G>
);
export const DownloadGlyph = (p: P) => (
  <G {...p}>
    <path d="M8 2.600v7.200M5.200 7.200 8 10l2.800-2.800M3 13.200h10" />
  </G>
);
