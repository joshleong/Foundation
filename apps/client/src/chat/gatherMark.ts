/**
 * ChatForm's mark: three people, and nothing on them (2026-12-31, Josh: "maybe we don't need the eyes in the icon, they
 * can just be the people"). A round head on round shoulders each, one primary colour each, the one in front cut clear of
 * the two behind so they stay three at 16 px. The app draws it (GatherArt.tsx) and scripts/chatform-icon.mjs writes the
 * same shapes into the installed icons, so there is one drawing.
 */

/** one person, in a box 100 wide with the shoulders' foot at 112 */
export const PERSON = { head: { cx: 50, cy: 28, r: 23 }, body: "M4 101C4 74 23 58 50 58S96 74 96 101Q96 112 85 112H15Q4 112 4 101Z" } as const;
/** back to front: where each stands and the token it wears */
export const TRIO = [
  { x: -1, y: -14, tone: "--color-chat-red" },
  { x: 85, y: -14, tone: "--color-chat-blue" },
  { x: 42, y: 12, tone: "--color-chat-yellow" },
] as const;
export const MARK_BOX = "0 -30 184 184";
/** how far the front one is cut clear, in the drawing's units */
export const CLEAR = 9;
