/**
 * How much of a set of cards the user would remember right now, from each card's
 * memory model (FSRS retrievability). Pure, and read straight from the schedule.
 */
import { scheduler, type CardSchedule } from './scheduler';

export interface RecallEstimate {
  /** Cards with a known memory state (reviewed at least once). */
  seen: number;
  total: number;
  /** Average chance of recalling a seen card now (0..1), or null while none has been seen. */
  seenAverage: number | null;
  /**
   * Expected share of all the cards recalled now (0..1): "readiness" for an exam on them.
   * Never-seen cards count as not known.
   */
  overall: number;
}

export function recallEstimate(
  cardIds: readonly string[],
  states: ReadonlyMap<string, CardSchedule>,
  now: number,
): RecallEstimate {
  let seen = 0;
  let sum = 0;
  for (const id of cardIds) {
    const state = states.get(id);
    const r = state ? scheduler.retrievability(state, now) : null;
    if (r === null) continue;
    seen++;
    sum += r;
  }
  const total = cardIds.length;
  return { seen, total, seenAverage: seen > 0 ? sum / seen : null, overall: total > 0 ? sum / total : 0 };
}
