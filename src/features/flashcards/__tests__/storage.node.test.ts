import { afterEach, describe, expect, it } from '@jest/globals';

import { openMigratedDatabase, type TestDatabase } from '@/test/sqlite.node';

import { scheduler } from '../scheduler';
import { newCardIdsSince, recordReview, reviewStatsSince } from '../storage';

let test: TestDatabase | undefined;
afterEach(() => test?.close());

const DAY = 86_400_000;
const today = new Date(2026, 11, 17, 0, 0).getTime();

function review(cardId: string, at: number, wasNew: boolean) {
  return recordReview(test!.db, {
    cardId,
    schedule: scheduler.review(null, 3, at),
    rating: 3,
    wasNew,
    reviewedAt: at,
    durationMs: null,
  });
}

describe('newCardIdsSince', () => {
  it('lists the cards first seen since the start of the day, one per first review', async () => {
    test = await openMigratedDatabase();
    await review('yesterday', today - DAY / 2, true);
    await review('a', today + 1000, true);
    await review('a', today + 2000, false); // a second look is not a new card
    await review('b', today + 3000, true);

    expect((await newCardIdsSince(test.db, today)).sort()).toEqual(['a', 'b']);
    // Same count as the "reviewed today" statistics use.
    expect((await reviewStatsSince(test.db, today)).newCards).toBe(2);
  });
});
