import { useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';

import { queryKeys } from '@/db/queries';
import { streakFromDays } from '@/lib/format';

import { loadActivityDays, recentExamAverage } from './storage';

export function useStreak(now: number): number | undefined {
  const db = useSQLiteContext();
  const days = useQuery({ queryKey: queryKeys.activity, queryFn: () => loadActivityDays(db) });
  return days.data ? streakFromDays(days.data, now) : undefined;
}

export function useExamAverage() {
  const db = useSQLiteContext();
  return useQuery({ queryKey: queryKeys.examAverage, queryFn: () => recentExamAverage(db) });
}
