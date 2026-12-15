// Real-time day and night. Time is always passed in; nothing here reads a clock.
export interface DayCycle {
  /** Length of one day in real milliseconds. */
  lengthMs: number;
  /** Offset into the day (from 0) at which night begins, and ends. Night does not wrap past midnight. */
  nightStartMs: number;
  nightEndMs: number;
}

const pos = (now: number, c: DayCycle): number => ((now % c.lengthMs) + c.lengthMs) % c.lengthMs;

export function isNight(now: number, c: DayCycle): boolean {
  const p = pos(now, c);
  return p >= c.nightStartMs && p < c.nightEndMs;
}

/** The next moment night begins, strictly after `now` unless it is exactly the start of night. */
export function nextNightfall(now: number, c: DayCycle): number {
  const p = pos(now, c);
  const dayStart = now - p;
  return p <= c.nightStartMs ? dayStart + c.nightStartMs : dayStart + c.lengthMs + c.nightStartMs;
}

/** The in-world clock, for display. The cycle is shared by everyone, so it does not depend on a time zone. */
export function clockOf(now: number, c: DayCycle): { hours: number; minutes: number; night: boolean } {
  const p = pos(now, c);
  const minutesInDay = Math.floor((p / c.lengthMs) * 24 * 60);
  return { hours: Math.floor(minutesInDay / 60), minutes: minutesInDay % 60, night: isNight(now, c) };
}
