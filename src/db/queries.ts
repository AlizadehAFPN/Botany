/**
 * Query keys and shared hooks for reading progress data with TanStack Query.
 * All progress keys start with 'progress', so one invalidation refreshes every
 * screen after the user studies something.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';


export const queryKeys = {
  progress: ['progress'] as const,
  cardStates: ['progress', 'card-states'] as const,
  reviewStats: (since: number) => ['progress', 'review-stats', since] as const,
  newCardsSince: (since: number) => ['progress', 'new-cards', since] as const,
  chapterProgress: ['progress', 'chapter-progress'] as const,
  attempts: ['progress', 'attempts'] as const,
  attempt: (id: string) => ['progress', 'attempt', id] as const,
  activity: ['progress', 'activity'] as const,
  dailyReviews: (since: number) => ['progress', 'daily-reviews', since] as const,
  examAverage: ['progress', 'exam-average'] as const,
  /** The courses one can study, and which ones this phone does (not progress: sync and joining change it). */
  courses: ['courses'] as const,
};

/** Call after the user changes their progress: refreshes every screen. */
export function useInvalidateProgress() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: queryKeys.progress }), [queryClient]);
}

/**
 * The current time, refreshed when the screen gains focus or the app returns to
 * the foreground — so "due today" counts stay right without a ticking timer.
 */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
    }, []),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => sub.remove();
  }, []);
  return now;
}
