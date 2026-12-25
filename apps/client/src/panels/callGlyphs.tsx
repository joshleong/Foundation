/** The call's own icons: one line weight, 16 px (panels/HuddleCall.tsx, DeviceChip.tsx, CameraAim.tsx, shell/HuddleTray.tsx). */

export const svg = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
export function LeaveGlyph() {
  return <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
    <path d="M1.3 10.2C2.8 7.7 6.5 6.5 10 6.5s7.2 1.2 8.7 3.7c.5.8.3 1.7-.5 2.1l-2.7 1.1c-.7.3-1.5-.1-1.7-.9l-.4-1.9a11.2 11.2 0 0 0-6.8 0l-.4 1.9c-.2.8-1 1.2-1.7.9l-2.7-1.1c-.8-.4-1-1.3-.5-2.1Z"/>
  </svg>;
}

export function MicGlyph() {
  return (
    <svg {...svg}>
      <rect x="5.5" y="2" width="5" height="8" rx="2.5" />
      <path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14" />
    </svg>
  );
}
export function MicOffGlyph() {
  return (
    <svg {...svg}>
      <path d="M10.5 6.5V4.5a2.5 2.5 0 0 0-5 0V8a2.5 2.5 0 0 0 .4 1.4M3.5 8a4.5 4.5 0 0 0 7.6 3.2M8 12.5V14M2.5 2.5l11 11" />
    </svg>
  );
}
export function CamGlyph() {
  return (
    <svg {...svg}>
      <rect x="1.5" y="4" width="9" height="8" rx="1.5" />
      <path d="M10.5 7l4-2.2v6.4l-4-2.2" />
    </svg>
  );
}
export function CamOffGlyph() {
  return (
    <svg {...svg}>
      <path d="M10.5 9.5V12h-7.5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 3 4M6 4h3a1.5 1.5 0 0 1 1.5 1.5V7l4-2.2v6.4M2 2l12 12" />
    </svg>
  );
}
export function ScreenGlyph() {
  return (
    <svg {...svg}>
      <rect x="1.5" y="2.5" width="13" height="9" rx="1.5" />
      <path d="M5.5 14h5M8 11.5V14M8 9V5M6 7l2-2 2 2" />
    </svg>
  );
}
export function SpeakerGlyph() {
  return (
    <svg {...svg}>
      <path d="M2 6.2h2.4L8 3.2v9.6L4.4 9.8H2zM10.6 5.8a3 3 0 0 1 0 4.4M12.6 3.8a6 6 0 0 1 0 8.4" />
    </svg>
  );
}
export function ChevronGlyph() {
  return (
    <svg {...svg}>
      <path d="M4 6.5l4 4 4-4" />
    </svg>
  );
}
/** the camera keeping someone in its picture: a person between the corners of a frame */
export function FollowGlyph() {
  return (
    <svg {...svg}>
      <path d="M2 5V3.2A1.2 1.2 0 0 1 3.2 2H5M11 2h1.8A1.2 1.2 0 0 1 14 3.2V5M14 11v1.8a1.2 1.2 0 0 1-1.2 1.2H11M5 14H3.2A1.2 1.2 0 0 1 2 12.8V11" />
      <circle cx="8" cy="6.3" r="1.7" />
      <path d="M4.9 11.4a3.1 3.1 0 0 1 6.2 0" />
    </svg>
  );
}
/** straight ahead */
export function CentreGlyph() {
  return (
    <svg {...svg}>
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2" />
    </svg>
  );
}
