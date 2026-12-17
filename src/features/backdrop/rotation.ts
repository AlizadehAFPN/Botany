/**
 * Which forest belongs to which day.
 *
 * The photograph changes once a day, at midnight. The days go by in rounds: a
 * round shows every photograph once, each round in an order of its own, and no
 * round opens with the photograph the one before it closed with. So every forest
 * comes back regularly, the order never becomes a habit, and two days in a row
 * never look the same.
 */
import { createRng, shuffle } from '@/lib/random';

const DAY = 86_400_000;

/** The local calendar day of `timestamp`, as a whole number that goes up by one at each midnight. */
export function dayNumber(timestamp: number): number {
  const d = new Date(timestamp);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
}

/** The first moment of the day after `timestamp`'s, device time. */
export function nextDayStart(timestamp: number): number {
  const d = new Date(timestamp);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/** The order of one round, before it is checked against the round before it. */
function shuffled(round: number, count: number): number[] {
  const all = Array.from({ length: count }, (_, i) => i);
  return shuffle(all, createRng(Math.imul(round, 0x9e3779b1) ^ 0x5bd1e995));
}

/** The place (0-based) of the photograph for `day` among `count` photographs. */
export function photoForDay(day: number, count: number): number {
  if (count <= 1) return 0;
  const round = Math.floor(day / count);
  const place = day - round * count;
  // Two photographs can only take turns.
  if (count === 2) return place;
  const order = shuffled(round, count);
  // The swap moves only the first two places, so the last place of a round is always the shuffled one.
  if (order[0] === shuffled(round - 1, count)[count - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order[place];
}
