/** The vault's own marks, drawn like the clipboard's: 16 px, one weight. */
const make = (d: string) => ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
export const LockGlyph = make("M5 7.200V5.200a3 3 0 0 1 6 0v2M3.800 7.200h8.400v6H3.800z");
export const PlusGlyph = make("M8 3.200v9.600M3.200 8h9.600");
export const CopyGlyph = make("M6 6h7v7H6zM10 6V3H3v7h3");
export const DoneGlyph = make("M3.400 8.600l3 3 6.200-7");
export const EyeGlyph = make("M1.800 8S4 4 8 4s6.200 4 6.200 4S12 12 8 12 1.800 8 1.800 8zM8 6.400a1.600 1.600 0 1 1 0 3.200 1.600 1.600 0 0 1 0-3.200z");
export const HideGlyph = make("M1.800 8S4 4 8 4s6.200 4 6.200 4S12 12 8 12 1.800 8 1.800 8zM3 13 13 3");
export const PenGlyph = make("M3 13l.6-2.600 7-7 2 2-7 7z");
export const TrashGlyph = make("M3 4.600h10M6.400 4.400V3h3.200v1.400M4.400 4.600l.6 8.400h6l.6-8.400");
export const FrontGlyph = make("M3 6.600h7v6.400H3zM6 4h7v6.400");
export const DownGlyph = make("M4 6.200l4 4 4-4");
export const DriveGlyph = make("M6 2.400h4v3.200H6zM4.800 5.600h6.400v8H4.800zM8 8.400v2.400");
export const WaysGlyph = make("M8.900 7.100a3 3 0 1 0-1.800 1.800l.9.9h1.400v1.400h1.400v1.400h2.200v-2z");
export const PasskeyGlyph = make("M6 7.600a2.400 2.400 0 1 0 0-4.800 2.400 2.400 0 0 0 0 4.800zM2.400 13c.2-2.400 1.600-3.800 3.600-3.800.8 0 1.500.2 2 .6M11.600 6.200a1.600 1.600 0 0 1 .6 3.100v3.900l-1.200-.9V9.300a1.600 1.600 0 0 1 .6-3.100z");
export const MailGlyph = make("M2.400 4h11.200v8H2.400zM2.600 4.400 8 8.800l5.400-4.400");
export const NoteGlyph = make("M6 11.600V3.600l6-1.200v7.800M6 11.600a1.600 1.600 0 1 1-1.600-1.600H6M12 10.200a1.600 1.600 0 1 1-1.600-1.600H12");
export const PaperGlyph = make("M4 2.400h5.600L12 4.800v8.800H4zM6 7h4M6 9.600h4");
export const FaceGlyph = make("M2.600 5.400V3.600c0-.6.4-1 1-1h1.800M10.600 2.600h1.800c.6 0 1 .4 1 1v1.800M13.400 10.600v1.800c0 .6-.4 1-1 1h-1.800M5.400 13.400H3.600c-.6 0-1-.4-1-1v-1.800M6 6.200v.8M10 6.200v.8M6 9.800c1.200 1 2.800 1 4 0");
export const BackGlyph = make("M9.800 3.400 5.200 8l4.600 4.600");
export const SyncGlyph = make("M13 6.400A5.200 5.200 0 0 0 3.600 5M3 2.800V5.200h2.400M3 9.600A5.200 5.200 0 0 0 12.400 11M13 13.200v-2.400h-2.400");
export const TimeGlyph = make("M8 2.400a5.600 5.600 0 1 1 0 11.200A5.600 5.600 0 0 1 8 2.400zM8 5v3.200l2 1.400");
