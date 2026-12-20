import { useMutation, useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

import { useCatalog } from '@/catalog/store';
import { queryKeys, useInvalidateProgress } from '@/db/queries';

import { nextReading, type NextReading } from './next';
import { loadChapterProgress, markChapterOpened, setChapterCompleted } from './storage';

export function useChapterProgress() {
  const db = useSQLiteContext();
  return useQuery({ queryKey: queryKeys.chapterProgress, queryFn: () => loadChapterProgress(db) });
}

export function useMarkChapterOpened() {
  const db = useSQLiteContext();
  const invalidate = useInvalidateProgress();
  return useMutation({
    mutationFn: (chapterId: string) => markChapterOpened(db, chapterId, Date.now()),
    onSuccess: invalidate,
  });
}

export function useSetChapterCompleted() {
  const db = useSQLiteContext();
  const invalidate = useInvalidateProgress();
  return useMutation({
    mutationFn: ({ chapterId, completed }: { chapterId: string; completed: boolean }) => {
      const now = Date.now();
      return setChapterCompleted(db, chapterId, completed ? now : null, now);
    },
    onSuccess: invalidate,
  });
}

/**
 * The chapter to read next: in the whole library, or in one course when `courseId` is given.
 * Only chapters this build has count: another phone may have opened a chapter of a course
 * this one does not have yet. Undefined while loading, null when everything is read.
 */
export function useNextReading(courseId?: string): NextReading | null | undefined {
  const catalog = useCatalog();
  const progress = useChapterProgress();
  return useMemo(() => {
    if (!progress.data) return undefined;
    const course = courseId ? catalog.course(courseId) : undefined;
    return nextReading(courseId ? (course ? [course] : []) : catalog.courses, progress.data);
  }, [catalog, progress.data, courseId]);
}

/** Chapters marked read since `since` (the start of today), among those this phone has. Undefined while loading. */
export function useChaptersReadSince(since: number): number | undefined {
  const catalog = useCatalog();
  const progress = useChapterProgress();
  return useMemo(() => {
    if (!progress.data) return undefined;
    let count = 0;
    for (const mark of progress.data.values()) {
      if (mark.completedAt != null && mark.completedAt >= since && catalog.chapter(mark.chapterId)) count++;
    }
    return count;
  }, [catalog, progress.data, since]);
}
