/**
 * Which of a long row of people are drawn (panels/MeetingLobby.tsx): the ones in the frame and a few either side. The
 * rest are room of the same width, so the scroll is as long as the row and nobody off it costs a picture.
 */
export interface Frame { from: number; to: number }

/** a shoulder's overlap (together.css --fig-lap, both sides): neighbours are this share of a figure apart */
export const APART = 0.74;
/** how many are drawn past each edge, so they are there before they are seen */
export const SPARE = 3;

export function frameOf(scroll: number, width: number, pitch: number, count: number, spare = SPARE): Frame {
  if (!(pitch > 0) || !(width > 0)) return { from: 0, to: Math.min(count, 12) };
  const first = Math.min(Math.max(0, Math.floor(scroll / pitch) - spare), Math.max(0, count - 1));
  // on an even one: the two greys of people asleep alternate down the row, and must not swap as it moves
  return { from: first - (first % 2), to: Math.min(count, Math.ceil((scroll + width) / pitch) + spare) };
}
