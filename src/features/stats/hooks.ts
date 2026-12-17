import { useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

import { queryKeys } from '@/db/queries';
import { localDayAt, streakFromDays } from '@/lib/format';

import { buildField, type Plot } from './field';
import { loadActivityDays, loadDailyReviewCounts, recentExamAverage } from './storage';

function useActivityDays() {
  const db = useSQLiteContext();
  return useQuery({ queryKey: queryKeys.activity, queryFn: () => loadActivityDays(db) });
}

export function useStreak(now: number): number | undefined {
  const days = useActivityDays();
  return days.data ? streakFromDays(days.data, now) : undefined;
}

export interface StudyField {
  /** One column per week, oldest first; each week runs Saturday to Friday. */
  weeks: Plot[][];
  /** Days with any study in the weeks shown. */
  activeDays: number;
  /** Cards reviewed in the weeks shown. */
  reviews: number;
}

/** The last `weeks` weeks as a grid of days shaded by how much was studied. */
export function useStudyField(now: number, weeks: number): StudyField | undefined {
  const db = useSQLiteContext();
  // From the first day of the oldest week shown (a week more than needed, never less).
  const since = localDayAt(now, -weeks * 7, 0);
  const days = useActivityDays();
  const counts = useQuery({ queryKey: queryKeys.dailyReviews(since), queryFn: () => loadDailyReviewCounts(db, since) });
  return useMemo(() => {
    if (!days.data || !counts.data) return undefined;
    const field = buildField(now, weeks, counts.data, new Set(days.data));
    const plots = field.flat();
    return {
      weeks: field,
      activeDays: plots.filter((p) => p.level > 0).length,
      reviews: plots.reduce((n, p) => n + p.reviews, 0),
    };
  }, [days.data, counts.data, now, weeks]);
}

export function useExamAverage() {
  const db = useSQLiteContext();
  return useQuery({ queryKey: queryKeys.examAverage, queryFn: () => recentExamAverage(db) });
}
