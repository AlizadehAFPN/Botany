import { useMutation, useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';

import { catalog } from '@/catalog/catalog';
import { queryKeys, useInvalidateProgress } from '@/db/queries';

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
 * The chapter opened most recently, for "continue reading". Only chapters this build has
 * count: another phone may have opened a chapter of a course this one does not have yet.
 */
export function useLastOpenedChapter(): string | undefined {
  const progress = useChapterProgress();
  if (!progress.data) return undefined;
  let best: { id: string; at: number } | undefined;
  for (const p of progress.data.values()) {
    if (p.openedAt == null || !catalog.chapter(p.chapterId)) continue;
    if (!best || p.openedAt > best.at) best = { id: p.chapterId, at: p.openedAt };
  }
  return best?.id;
}
