/**
 * The study field: the last weeks as a grid of plots, one per day, shaded by how
 * much was reviewed that day. Pure layout of data; the screen draws it.
 */
import { dayKey } from '@/lib/format';

export type PlotLevel = 0 | 1 | 2 | 3 | 4;

export interface Plot {
  /** Local calendar day, YYYY-MM-DD. */
  key: string;
  reviews: number;
  level: PlotLevel;
  today: boolean;
  /** A day of this week that has not come yet. */
  future: boolean;
}

/** Reviews in a day needed for each shade. A day with other study (reading, an exam) counts as the lightest. */
const LEVELS: readonly number[] = [1, 10, 30, 60];

export function plotLevel(reviews: number, active: boolean): PlotLevel {
  let level = 0;
  for (const min of LEVELS) if (reviews >= min) level++;
  return (level === 0 && active ? 1 : level) as PlotLevel;
}

/** Position of a day in the Iranian week: Saturday 0 … Friday 6. */
export function weekdayIndex(timestamp: number): number {
  return (new Date(timestamp).getDay() + 1) % 7;
}

/**
 * `weeks` columns, oldest first; each column is one week, Saturday to Friday.
 * The last column is the current week, with the days still to come marked `future`.
 */
export function buildField(
  now: number,
  weeks: number,
  reviews: ReadonlyMap<string, number>,
  activeDays: ReadonlySet<string>,
): Plot[][] {
  const todayKey = dayKey(now);
  const todayIndex = weekdayIndex(now);
  // Calendar arithmetic on a noon anchor, so a DST change can never skip or repeat a day.
  const start = new Date(now);
  start.setHours(12, 0, 0, 0);
  start.setDate(start.getDate() - todayIndex - (weeks - 1) * 7);

  const columns: Plot[][] = [];
  for (let w = 0; w < weeks; w++) {
    const column: Plot[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      const key = dayKey(date.getTime());
      const count = reviews.get(key) ?? 0;
      const future = w === weeks - 1 && d > todayIndex;
      column.push({
        key,
        reviews: future ? 0 : count,
        level: future ? 0 : plotLevel(count, activeDays.has(key)),
        today: key === todayKey,
        future,
      });
    }
    columns.push(column);
  }
  return columns;
}
