/**
 * How far the cards of a course or chapter have grown: still seeds (never seen),
 * sprouting (being learned in short steps) or grown (learned, now only reviewed).
 * Pure, and read straight from the schedule: nothing extra is stored.
 */
import { scheduler, type CardSchedule } from './scheduler';

export interface GrowthCounts {
  /** Never reviewed. */
  seed: number;
  /** Seen, still in short-term (re)learning. */
  sprout: number;
  /** Learned: scheduled in days. */
  grown: number;
  total: number;
}

export function growthCounts(cardIds: readonly string[], states: ReadonlyMap<string, CardSchedule>): GrowthCounts {
  let sprout = 0;
  let grown = 0;
  for (const id of cardIds) {
    const state = states.get(id);
    if (!state) continue;
    if (scheduler.isLearning(state)) sprout++;
    else grown++;
  }
  return { seed: cardIds.length - sprout - grown, sprout, grown, total: cardIds.length };
}
