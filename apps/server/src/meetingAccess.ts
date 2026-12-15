import { db, one } from "./db.ts";

// The Grid document is editable. Neither a panel flag nor a copied link authorizes access.
db.exec("create table if not exists grid_meetings (board text, portal text, draft text not null, sent_at integer, sending integer, primary key(board,portal))");

export type MeetingDraft = {
  startsAt: number; durationMinutes: number; name: string; attendees: string[]; revision: string;
  organizerId?: string; private?: boolean; agenda?: string;
};

export function meetingDraft(board: string, portal: string): MeetingDraft | null {
  const row = one<{ draft: string }>("select draft from grid_meetings where board=? and portal=?", board, portal);
  return row ? JSON.parse(row.draft) : null;
}

export function isPrivateMeeting(board: string, portal: string) {
  return meetingDraft(board, portal)?.private === true;
}

/** Apply in addition to the normal Grid membership check, including when the card is gone. */
export function mayEnterMeeting(user: { id: string; email?: string } | null | undefined, board: string, portal: string) {
  const draft = meetingDraft(board, portal);
  if (!draft?.private) return true;
  return !!user && user.id !== "agent" && (draft.organizerId === user.id || !!user.email && draft.attendees.includes(user.email.trim().toLowerCase()));
}
