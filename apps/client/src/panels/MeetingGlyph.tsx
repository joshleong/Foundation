import { ChatMark, IconHash } from "../chat/Icons";

const marks = {
  huddle: <><circle cx="8" cy="3.7" r="2"/><circle cx="3.9" cy="10.9" r="2"/><circle cx="12.1" cy="10.9" r="2"/><path d="M4.9 5.4a5.6 5.6 0 0 0-1.9 2.4M11.1 5.4A5.6 5.6 0 0 1 13 7.8M6.7 13.4a5.6 5.6 0 0 0 2.6 0"/></>,
  list: <><circle cx="3.4" cy="4.6" r="1.3"/><circle cx="3.4" cy="11.4" r="1.3"/><path d="M7.2 4.6H14M7.2 11.4H14"/></>,
  people: <><circle cx="8" cy="5.2" r="2.2"/><path d="M3.9 13.2c.2-3 1.8-4.4 4.1-4.4s3.9 1.4 4.1 4.4"/><path d="M3.9 3.6a1.8 1.8 0 0 0 0 3.2M1.2 11.4c.1-1.7.7-2.7 1.8-3.2M12.1 3.6a1.8 1.8 0 0 1 0 3.2M14.8 11.4c-.1-1.7-.7-2.7-1.8-3.2"/></>,
  record: <><circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></>,
  access: <><path d="M8 1.5 2.5 4v3.4c0 3 2.3 5.5 5.5 7.1 3.2-1.6 5.5-4.1 5.5-7.1V4z"/><path d="m5.6 7.8 1.6 1.6 3.3-3.3"/></>,
  review: <path d="M2 6v4m3-7v10m3-8v6m3-9v12m3-8v4"/>,
  calendar: <><rect x="2" y="3.5" width="12" height="10.5" rx="2"/><path d="M5 2v3m6-3v3M2 7h12M5 10h2"/></>,
  back: <path d="M7 3 2 8l5 5M2 8h12"/>,
  next: <path d="m6 3 5 5-5 5"/>,
  transcript: <><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><path d="M4.5 6.5h7m-7 3h4"/></>,
  clock: <><circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/></>,
  check: <path d="m2.5 8 3.5 3.5L13.5 4"/>,
};

export function MeetingGlyph({ name }: { name: keyof typeof marks | "ChatForm" | "Slack" }) {
  if (name === "ChatForm") return <ChatMark />;
  if (name === "Slack") return <IconHash size={16} />;
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {marks[name]}
  </svg>;
}
