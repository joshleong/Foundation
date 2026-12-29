/**
 * What the sign-in's ring is made of: the days of this year, and the moon on each. Pure, so `test/year-ring.test.ts`
 * holds it to an almanac. Nothing here is made up for the look: the wave that runs round the ring is the moon's.
 */

const DAY = 86_400_000;
/** a new moon (6 January 2000, 18:14 UTC) and the mean time from one to the next, in days */
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const SYNODIC = 29.530588853;

/** where the moon is in its month: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter (the mean moon: right to within about 14 hours) */
export function moonPhase(at: number): number {
  const turns = (at - NEW_MOON) / DAY / SYNODIC;
  return turns - Math.floor(turns);
}

/** how much of the moon's face is lit, 0 to 1 */
export const moonLit = (at: number) => (1 - Math.cos(moonPhase(at) * 2 * Math.PI)) / 2;

const MOONS = ["New moon", "Waxing crescent moon", "First quarter moon", "Waxing gibbous moon", "Full moon", "Waning gibbous moon", "Last quarter moon", "Waning crescent moon"];
export const moonName = (at: number) => MOONS[Math.floor(moonPhase(at) * 8 + 0.5) % 8];

/** the sun's height through the year, 0 at one solstice (December) to 1 at the other (June) */
export function sunHeight(at: number): number {
  const year = new Date(at).getUTCFullYear();
  const day = (at - Date.UTC(year, 0, 1)) / DAY;
  return (1 - Math.cos(((day + 10) / 365.2422) * 2 * Math.PI)) / 2;
}

export interface RingDay {
  /** noon that day, where the person is */
  at: number;
  date: number;
  month: number;
  monday: boolean;
  lit: number;
  sun: number;
}

/** every day of the year `now` is in, by the person's own calendar */
export function yearDays(now: Date): RingDay[] {
  const year = now.getFullYear();
  const days: RingDay[] = [];
  for (let d = new Date(year, 0, 1, 12); d.getFullYear() === year; d = new Date(year, d.getMonth(), d.getDate() + 1, 12)) {
    const at = d.getTime();
    days.push({ at, date: d.getDate(), month: d.getMonth(), monday: d.getDay() === 1, lit: moonLit(at), sun: sunHeight(at) });
  }
  return days;
}

/** today's place in `yearDays`, from 0 */
export const dayOfYear = (now: Date) => Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime() - new Date(now.getFullYear(), 0, 1, 12).getTime()) / DAY);
