import { useMemo } from 'react';

import { useCatalog } from '@/catalog/store';
import type { Chapter } from '@/catalog/types';
import { useCardCounts, useExamStarts, useNewCardsToday, useTodayReviewStats } from '@/features/flashcards/hooks';
import { readingOrder } from '@/features/library/shelf';
import { useChapterProgress, useChaptersReadSince } from '@/features/reader/hooks';
import { nextReading, type NextReadingKind } from '@/features/reader/next';
import { startOfDay } from '@/lib/format';

import { byExam, dayPlan, nearestExam, type DayPlan, type ExamAhead } from './plan';

export interface Day {
  plan: DayPlan;
  /** Cards a review would show now, and what they are made of. */
  waiting: number;
  due: number;
  fresh: number;
  /** Cards reviewed today, and chapters marked read today. */
  reviewed: number;
  readToday: number;
  /** Whether the library has any cards at all. */
  hasCards: boolean;
  /** The chapter to read next, across the library. */
  reading: { chapter: Chapter; kind: NextReadingKind } | null;
  /** The exam that comes first. */
  exam: ExamAhead | null;
}

/** Everything the day's sheet shows (plan.ts decides the steps). Undefined while loading. */
export function useDay(now: number): Day | undefined {
  const catalog = useCatalog();
  const chapterIds = catalog.allChapterIds();
  const counts = useCardCounts(chapterIds, now);
  const fresh = useNewCardsToday(chapterIds, now);
  const today = useTodayReviewStats(now);
  const progress = useChapterProgress();
  const readToday = useChaptersReadSince(startOfDay(now));
  const examStarts = useExamStarts();

  // Reading goes on in the professor's notes, where it was left, until they are all read; then in the
  // books. With nothing open, the course whose exam comes first.
  const reading = useMemo(() => {
    if (!progress.data) return undefined;
    const marks = progress.data;
    const courses = byExam(catalog.courses, examStarts, now).map((course) => ({ chapterIds: readingOrder(catalog, course.id, marks) }));
    const next = nextReading(courses, progress.data);
    const chapter = next ? catalog.chapter(next.chapterId) : undefined;
    return next && chapter ? { chapter, kind: next.kind } : null;
  }, [catalog, progress.data, examStarts, now]);

  if (!counts || fresh === undefined || reading === undefined || readToday === undefined || !today.data) return undefined;
  const waiting = counts.due + fresh;
  const reviewed = today.data.reviews;
  return {
    plan: dayPlan({ waiting, reviewed, hasReading: reading !== null, readToday }),
    waiting,
    due: counts.due,
    fresh,
    reviewed,
    readToday,
    hasCards: counts.total > 0,
    reading,
    exam: nearestExam(
      catalog.courses.map((course) => course.id),
      examStarts,
      now,
    ),
  };
}
