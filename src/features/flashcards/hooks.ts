import { useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

import { useCatalog } from '@/catalog/store';
import { queryKeys } from '@/db/queries';
import { startOfDay } from '@/lib/format';
import { useSettings } from '@/settings/store';

import { growthCounts, type GrowthCounts } from './growth';
import { countCards, newCardBudgets, newCardsForToday, type CardCounts } from './queue';
import { recallEstimate, type RecallEstimate } from './recall';
import { createFsrsScheduler, type Scheduler } from './scheduler';
import { loadCardStates, newCardIdsSince, reviewStatsSince } from './storage';

export function useCardStates() {
  const db = useSQLiteContext();
  return useQuery({ queryKey: queryKeys.cardStates, queryFn: () => loadCardStates(db) });
}

export function useTodayReviewStats(now: number) {
  const db = useSQLiteContext();
  const since = startOfDay(now);
  return useQuery({ queryKey: queryKeys.reviewStats(since), queryFn: () => reviewStatsSince(db, since) });
}

/**
 * How many new cards may still be introduced today, per course: the daily setting applies to
 * each course on its own, so studying a new course never takes cards from another.
 */
export function useNewCardsLeft(now: number): ReadonlyMap<string, number> | undefined {
  const catalog = useCatalog();
  const db = useSQLiteContext();
  const perDay = useSettings((s) => s.newCardsPerDay);
  const since = startOfDay(now);
  const introduced = useQuery({ queryKey: queryKeys.newCardsSince(since), queryFn: () => newCardIdsSince(db, since) });
  return useMemo(
    () =>
      introduced.data
        ? newCardBudgets(
            catalog.courses.map((c) => c.id),
            introduced.data,
            perDay,
            (id) => catalog.card(id)?.courseId,
          )
        : undefined,
    [catalog, introduced.data, perDay],
  );
}

/** How many never-seen cards of these chapters a review would introduce now. */
export function useNewCardsToday(chapterIds: readonly string[], now: number): number | undefined {
  const catalog = useCatalog();
  const states = useCardStates();
  const newLeft = useNewCardsLeft(now);
  const key = chapterIds.join('|');
  return useMemo(() => {
    if (!states.data || !newLeft) return undefined;
    const cardIds = catalog.cardsIn(key ? key.split('|') : []).map((c) => c.id);
    return newCardsForToday({ cardIds, states: states.data, newLimit: newLeft, courseOf: (id) => catalog.card(id)?.courseId }).length;
  }, [catalog, states.data, newLeft, key]);
}

/** Due/new/total card counts for a set of chapters. */
export function useCardCounts(chapterIds: readonly string[], now: number): CardCounts | undefined {
  const catalog = useCatalog();
  const states = useCardStates();
  const key = chapterIds.join('|');
  return useMemo(() => {
    if (!states.data) return undefined;
    const ids = catalog.cardsIn(key ? key.split('|') : []).map((c) => c.id);
    return countCards(ids, states.data, now);
  }, [catalog, states.data, key, now]);
}

/** How far the cards of these chapters have grown: never seen, being learned, learned. */
export function useGrowth(chapterIds: readonly string[]): GrowthCounts | undefined {
  const catalog = useCatalog();
  const states = useCardStates();
  const key = chapterIds.join('|');
  return useMemo(() => {
    if (!states.data) return undefined;
    const ids = catalog.cardsIn(key ? key.split('|') : []).map((c) => c.id);
    return growthCounts(ids, states.data);
  }, [catalog, states.data, key]);
}

/** How much of these chapters' cards the user would remember now (see recall.ts). */
export function useRecall(chapterIds: readonly string[], now: number): RecallEstimate | undefined {
  const catalog = useCatalog();
  const states = useCardStates();
  const key = chapterIds.join('|');
  return useMemo(() => {
    if (!states.data) return undefined;
    const ids = catalog.cardsIn(key ? key.split('|') : []).map((c) => c.id);
    return recallEstimate(ids, states.data, now);
  }, [catalog, states.data, key, now]);
}

/** The scheduler for reviews, timed for the recall target the user picked in settings. */
export function useScheduler(): Scheduler {
  const retention = useSettings((s) => s.desiredRetention);
  return useMemo(() => createFsrsScheduler({ retention }), [retention]);
}
