import { ChatMark, IconHash } from "../chat/Icons";

const marks = {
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
