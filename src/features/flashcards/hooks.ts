import { useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo } from 'react';

import { decodeScope, scopeCards } from '@/catalog/scope';
import { useCatalog } from '@/catalog/store';
import { queryKeys } from '@/db/queries';
import { useChapterProgress } from '@/features/reader/hooks';
import { startOfDay, timestamp } from '@/lib/format';
import { useSettings } from '@/settings/store';

import { examStartOf, newCardsQuota, statesBeforeExams } from './deadline';
import { growthCounts, type GrowthCounts } from './growth';
import { countCards, newCardBudgets, newCardsForToday, type CardCounts } from './queue';
import { recallEstimate, type RecallEstimate } from './recall';
import { createFsrsScheduler, type CardSchedule, type Scheduler } from './scheduler';
import { loadCardStates, newCardIdsSince, reviewStatsSince } from './storage';

/** Each course's exam start (local midnight), from the dates in settings. */
export function useExamStarts(): ReadonlyMap<string, number> {
  const examDates = useSettings((s) => s.examDates);
  return useMemo(() => {
    const starts = new Map<string, number>();
    for (const [courseId, date] of Object.entries(examDates ?? {})) {
      const start = examStartOf(date);
      if (start !== null) starts.set(courseId, start);
    }
    return starts;
  }, [examDates]);
}

/** The exam start of a card's course, or null when its course has no exam date. */
export function useExamStartOfCard(): (cardId: string) => number | null {
  const catalog = useCatalog();
  const starts = useExamStarts();
  return useCallback(
    (cardId: string) => {
      const courseId = catalog.card(cardId)?.courseId;
      return (courseId !== undefined ? starts.get(courseId) : undefined) ?? null;
    },
    [catalog, starts],
  );
}

/**
 * Every reviewed card's schedule, as studying should see it: a due date that would fall after
 * the final review days of the card's exam is moved onto one of them (deadline.ts). What is
 * stored stays as FSRS wrote it.
 */
export function useCardStates() {
  const db = useSQLiteContext();
  const examStartOfCard = useExamStartOfCard();
  const select = useCallback(
    (states: Map<string, CardSchedule>) => statesBeforeExams(states, examStartOfCard, timestamp()),
    [examStartOfCard],
  );
  return useQuery({ queryKey: queryKeys.cardStates, queryFn: () => loadCardStates(db), select });
}

export function useTodayReviewStats(now: number) {
  const db = useSQLiteContext();
  const since = startOfDay(now);
  return useQuery({ queryKey: queryKeys.reviewStats(since), queryFn: () => reviewStatsSince(db, since) });
}

export interface NewCardRules {
  /** New cards each course may still introduce today. */
  newLimit: ReadonlyMap<string, number>;
  /** A never-seen card may be introduced only once its chapter is marked read. */
  allowNew: (cardId: string) => boolean;
}

/**
 * Which new cards may come today. Only cards of chapters marked read; and per course, the
 * daily setting, or for a course with an exam date its share of the read chapters' cards
 * over the days left (deadline.ts). Each course counts on its own, so studying one never
 * takes new cards from another.
 */
export function useNewCardRules(now: number): NewCardRules | undefined {
  const catalog = useCatalog();
  const db = useSQLiteContext();
  const perDay = useSettings((s) => s.newCardsPerDay);
  const examStarts = useExamStarts();
  const states = useCardStates();
  const progress = useChapterProgress();
  const since = startOfDay(now);
  const introduced = useQuery({ queryKey: queryKeys.newCardsSince(since), queryFn: () => newCardIdsSince(db, since) });
  return useMemo(() => {
    if (!introduced.data || !states.data || !progress.data) return undefined;
    const seen = states.data;
    const read = progress.data;
    const allowNew = (cardId: string) => {
      const chapterId = catalog.card(cardId)?.chapterId;
      return chapterId !== undefined && read.get(chapterId)?.completedAt != null;
    };
    const quota = (courseId: string, usedToday: number) => {
      const examStart = examStarts.get(courseId);
      if (examStart === undefined) return perDay;
      const chapterIds = catalog.course(courseId)?.chapterIds ?? [];
      const unseen = catalog.cardsIn(chapterIds).filter((c) => !seen.has(c.id) && allowNew(c.id)).length;
      return newCardsQuota(unseen + usedToday, examStart, now, perDay);
    };
    const newLimit = newCardBudgets(
      catalog.courses.map((c) => c.id),
      introduced.data,
      quota,
      (id) => catalog.card(id)?.courseId,
    );
    return { newLimit, allowNew };
  }, [catalog, introduced.data, states.data, progress.data, examStarts, perDay, now]);
}

/** How many never-seen cards of these chapters a review would introduce now. */
export function useNewCardsToday(chapterIds: readonly string[], now: number): number | undefined {
  const catalog = useCatalog();
  const states = useCardStates();
  const rules = useNewCardRules(now);
  const key = chapterIds.join('|');
  return useMemo(() => {
    if (!states.data || !rules) return undefined;
    const cardIds = catalog.cardsIn(key ? key.split('|') : []).map((c) => c.id);
    return newCardsForToday({
      cardIds,
      states: states.data,
      newLimit: rules.newLimit,
      courseOf: (id) => catalog.card(id)?.courseId,
      allowNew: rules.allowNew,
    }).length;
  }, [catalog, states.data, rules, key]);
}

export interface ScopeWaiting {
  /** Reviewed before and due now. */
  due: number;
  /** Never-seen cards a review would bring in now. */
  fresh: number;
  /** Every card of the scope. */
  total: number;
}

/**
 * What waits today in a scope (catalog/scope.ts), given as its route param: the same numbers
 * as useCardCounts and useNewCardsToday, counted over the scope's own cards. A book reviewed
 * without its helper cards («فقط جزوه») leaves them out of the count too.
 */
export function useScopeWaiting(scope: string, now: number): ScopeWaiting | undefined {
  const catalog = useCatalog();
  const states = useCardStates();
  const rules = useNewCardRules(now);
  return useMemo(() => {
    if (!states.data || !rules) return undefined;
    const cardIds = scopeCards(catalog, decodeScope(catalog, scope)).map((c) => c.id);
    const fresh = newCardsForToday({
      cardIds,
      states: states.data,
      newLimit: rules.newLimit,
      courseOf: (id) => catalog.card(id)?.courseId,
      allowNew: rules.allowNew,
    }).length;
    return { due: countCards(cardIds, states.data, now).due, fresh, total: cardIds.length };
  }, [catalog, states.data, rules, scope, now]);
}

/** How many never-seen cards of these chapters wait for their chapter to be marked read. */
export function useCardsAwaitingRead(chapterIds: readonly string[]): number | undefined {
  const catalog = useCatalog();
  const states = useCardStates();
  const progress = useChapterProgress();
  const key = chapterIds.join('|');
  return useMemo(() => {
    if (!states.data || !progress.data) return undefined;
    const read = progress.data;
    return (key ? key.split('|') : [])
      .filter((id) => read.get(id)?.completedAt == null)
      .reduce((n, id) => n + (catalog.chapter(id)?.cardIds.filter((c) => !states.data.has(c)).length ?? 0), 0);
  }, [catalog, states.data, progress.data, key]);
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
