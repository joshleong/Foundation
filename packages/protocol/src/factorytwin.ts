/** Older clients format both fields as numbers. A duration of zero is unknown, but elapsed zero is valid. */
export interface TwinTiming {
  t: number;
  seconds: number;
  elapsedUnknown?: true;
}

const secs = (n: number) => (n >= 100 ? `${Math.round(n)} s` : `${n.toFixed(1)} s`);

/** Only the bar stops at the end of the run. The label keeps the actual elapsed time. */
export function twinProgress({ t, seconds, elapsedUnknown }: TwinTiming): { label: string; fraction: number | null } {
  const elapsed = !elapsedUnknown && Number.isFinite(t) && t >= 0;
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return { label: elapsed ? `${secs(t)} elapsed · duration unknown` : "Time unknown", fraction: null };
  }
  if (!elapsed) return { label: `Elapsed time unknown · ${secs(seconds)} total`, fraction: null };
  return { label: `${secs(t)} of ${secs(seconds)}`, fraction: Math.min(1, t / seconds) };
}
