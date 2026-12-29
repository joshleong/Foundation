/** An icon for each kind of thing that happens (docs/timeline.md §3): one stroke weight on a 16-unit square, drawn by us. */

import type { EventIcon as Icon } from "./story";

const PATHS: Record<Icon, React.ReactNode> = {
  add: <path d="M8 3.5v9M3.5 8h9" />,
  remove: <path d="M3 4.8h10M6.3 4.8V3.2h3.4v1.6M4.4 4.8l.6 8h6l.6-8" />,
  move: <path d="M2.8 8h10M9.6 4.6 13 8l-3.4 3.4M2.8 4.6v6.8" />,
  resize: <path d="M9.4 3H13v3.6M13 3 8.8 7.2M6.6 13H3V9.4M3 13l4.2-4.2" />,
  rename: <path d="M3 12.8h10M4.6 9.8 8 3.2l3.4 6.6M5.7 7.8h4.6" />,
  edit: <path d="M3 13l.7-2.9 6.9-6.9 2.2 2.2-6.9 6.9ZM9.2 4.6l2.2 2.2" />,
  pile: <path d="M4.2 2.8h7.6v5H4.2ZM3 10.2h10M4.4 12.8h7.2" />,
  unpile: <path d="M5.4 2.4 12.6 4l-1.1 4.8L4.3 7.2ZM3 10.6h10M4.4 13.2h7.2" />,
  section: <path d="M2.6 3h10.8v10H2.6ZM2.6 6h10.8M8 8v3.2M6.4 9.6h3.2" />,
  "section-remove": <path d="M2.6 3h10.8v10H2.6ZM2.6 6h10.8M6.4 9.6h3.2" />,
  mode: <path d="M2.8 3h4.4v4.4H2.8ZM9.6 3h3.6M9.6 5.2h3.6M9.6 7.4h2M2.8 10h10.4v3H2.8Z" />,
  archive: <path d="M2.6 3.2h10.8v3H2.6ZM3.6 6.2V13h8.8V6.2M6.4 8.6h3.2" />,
  restore: <path d="M2.6 8.6V13h10.8V8.6M8 10.4V3M5.2 5.8 8 3l2.8 2.8" />,
  track: <path d="M2.6 3h10.8v10H2.6ZM6.2 3v10M9.8 3v10" />,
  wire: <><circle cx="3.8" cy="11.4" r="1.5" /><circle cx="12.2" cy="4.6" r="1.5" /><path d="M5.3 11.4C9.6 11.4 6.4 4.6 10.7 4.6" /></>,
  unwire: <><circle cx="3.8" cy="11.4" r="1.5" /><circle cx="12.2" cy="4.6" r="1.5" /><path d="M5.3 11.4h1.5M9.2 4.6h1.5M6.6 6.6l2.8 2.8" /></>,
  commit: <><circle cx="8" cy="8" r="2.6" /><path d="M1.8 8h3.6M10.6 8h3.6" /></>,
  chat: <path d="M2.8 4.4c0-.8.6-1.4 1.4-1.4h7.6c.8 0 1.4.6 1.4 1.4v4.8c0 .8-.6 1.4-1.4 1.4H7.4L4.4 13v-2.4h-.2c-.8 0-1.4-.6-1.4-1.4Z" />,
  ask: <><path d="M5.8 6.2c0-1.4 1-2.4 2.3-2.4s2.2.9 2.2 2.1c0 1.7-2.2 1.8-2.2 3.5" /><path d="M8.1 12.2v.1" strokeWidth="1.9" /></>,
  answer: <path d="M6.2 3.8 2.8 7.2l3.4 3.4M2.8 7.2h6.6c2 0 3.6 1.5 3.6 3.5v1.5" />,
  huddle: <><circle cx="5.4" cy="6" r="1.9" /><circle cx="10.8" cy="6" r="1.9" /><path d="M2 12.6c.2-2 1.6-3.2 3.4-3.2s3 1 3.3 2.4M9.3 9.7c.4-.2.9-.3 1.5-.3 1.8 0 3.1 1.2 3.3 3.2" /></>,
  join: <path d="M7 3h5.4v10H7M2.6 8h6.2M6.4 5.6 8.8 8l-2.4 2.4" />,
  leave: <path d="M9 3H3.6v10H9M7.2 8h6.2M11 5.6 13.4 8 11 10.4" />,
  here: <><circle cx="8" cy="5.4" r="2.3" /><path d="M3.6 13c.3-2.7 2-4.2 4.4-4.2s4.1 1.5 4.4 4.2" /></>,
  run: <path d="M8 2.4c.4 3 1.6 4.2 4.8 5.6C9.6 9.4 8.4 10.6 8 13.6 7.6 10.6 6.4 9.4 3.2 8 6.4 6.6 7.6 5.4 8 2.4Z" />,
  seat: <path d="M4.6 2.8v5.8h6.8M11.4 8.6v4.6M4.6 8.6v4.6M4.6 6h5" />,
  say: <path d="M3 6.4v3.2h2.2L8.8 12.4V3.6L5.2 6.4ZM11 6c1 1.2 1 2.8 0 4" />,
  tool: <path d="M12.9 5.3a3.2 3.2 0 0 1-4.3 3.7L5 12.6a1.2 1.2 0 0 1-1.7-1.7L6.9 7.3a3.2 3.2 0 0 1 3.7-4.3L8.9 4.8l.4 1.8 1.8.4Z" />,
  code: <path d="M5.6 4.8 2.6 8l3 3.2M10.4 4.8l3 3.2-3 3.2" />,
  terminal: <path d="M3 4.6 6.2 8 3 11.4M8 12h5" />,
  prompt: <path d="M3.4 2.8h9.2v10.4H3.4ZM5.8 5.8h4.4M5.8 8h4.4M5.8 10.2h2.4" />,
  voice: <path d="M3 7v2M5.5 4.8v6.4M8 3v10M10.5 5.4v5.2M13 7v2" />,
  video: <path d="M2.4 4.6h7.4v6.8H2.4ZM9.8 7.2l3.8-2v5.6l-3.8-2" />,
  other: <circle cx="8" cy="8" r="2.2" />,
};

export function EventIcon({ icon, size = 14 }: { icon: Icon; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden data-event-icon={icon}>
      {PATHS[icon]}
    </svg>
  );
}
