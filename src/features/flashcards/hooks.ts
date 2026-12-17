import { useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

import { catalog } from '@/catalog/catalog';
import { queryKeys } from '@/db/queries';
import { startOfDay } from '@/lib/format';
import { useSettings } from '@/settings/store';

import { countCards, type CardCounts } from './queue';
import { loadCardStates, reviewStatsSince } from './storage';

export function useCardStates() {
  const db = useSQLiteContext();
  return useQuery({ queryKey: queryKeys.cardStates, queryFn: () => loadCardStates(db) });
}

export function useTodayReviewStats(now: number) {
  const db = useSQLiteContext();
  const since = startOfDay(now);
  return useQuery({ queryKey: queryKeys.reviewStats(since), queryFn: () => reviewStatsSince(db, since) });
}

/** How many new cards may still be introduced today. */
export function useNewCardsLeft(now: number): number | undefined {
  const perDay = useSettings((s) => s.newCardsPerDay);
  const stats = useTodayReviewStats(now);
  return stats.data ? Math.max(0, perDay - stats.data.newCards) : undefined;
}

/** Due/new/total card counts for a set of chapters. */
export function useCardCounts(chapterIds: readonly string[], now: number): CardCounts | undefined {
  const states = useCardStates();
  const key = chapterIds.join('|');
  return useMemo(() => {
    if (!states.data) return undefined;
    const ids = catalog.cardsIn(key ? key.split('|') : []).map((c) => c.id);
    return countCards(ids, states.data, now);
  }, [states.data, key, now]);
}
