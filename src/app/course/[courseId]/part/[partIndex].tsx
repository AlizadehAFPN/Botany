import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { encodeScope } from '@/catalog/scope';
import { useCatalog } from '@/catalog/store';
import type { Chapter, Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { ChapterTimeline } from '@/features/library/components/ChapterTimeline';
import { CourseCover, CoverStats } from '@/features/library/components/CourseCover';
import { StudyActions } from '@/features/library/components/StudyActions';
import { courseArt } from '@/features/library/courseArt';
import { useChapterProgress, useNextReading } from '@/features/reader/hooks';
import { isGlossary } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { AppText, Columns, EmptyState, HeroChip, ProgressBar, scaled, Screen, SectionHeader, useLayout, useTheme } from '@/ui';

/** One part of a course: what can be done with its cards, and its chapters along the stem, as on a course without parts. */
export default function PartScreen() {
  const catalog = useCatalog();
  const { courseId, partIndex } = useLocalSearchParams<{ courseId: string; partIndex: string }>();
  const course = catalog.course(courseId);
  const parts = course ? catalog.partsOf(course.id) : [];
  const index = Number(partIndex);
  const part = course && course.parts.length > 0 ? parts[index] : undefined;
  const now = useNow();
  const theme = useTheme();
  const layout = useLayout();
  const progress = useChapterProgress();
  const courseNext = useNextReading(courseId)?.chapterId;

  if (!course || !part) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
      </Screen>
    );
  }

  const art = courseArt(course);
  const tint = theme.dark ? art.onDark : art.onLight;
  const isRead = (chapter: Chapter) => progress.data?.get(chapter.id)?.completedAt != null;
  // The chapters there are to read: the glossary is not one of them.
  const toRead = part.chapters.filter((chapter) => !isGlossary(chapter.id));
  const read = toRead.filter(isRead).length;
  // The part's next chapter: the one the course sends the reader to when it is in this part,
  // otherwise the part's first one not marked as read, wherever the rest of the course stands.
  const nextId = part.chapters.some((chapter) => chapter.id === courseNext)
    ? courseNext
    : progress.data
      ? toRead.find((chapter) => !isRead(chapter))?.id
      : undefined;

  return (
    <Screen bottomInset width={layout.size === 'expanded' ? 'wide' : 'reading'}>
      <Stack.Screen options={{ title: '' }} />
      <Columns
        weights={[5, 6]}
        lead={
          <>
            <Cover
              course={course}
              title={part.title ?? course.title}
              number={index + 1}
              count={parts.length}
              chapters={part.chapters}
              toRead={toRead.length}
              read={read}
            />
            <StudyActions
              chapterIds={part.chapters.map((chapter) => chapter.id)}
              scope={encodeScope({ type: 'part', courseId: course.id, index })}
              now={now}
              examLabel={t.library.examPart}
            />
          </>
        }>
        <View style={styles.section}>
          <SectionHeader title={t.library.chaptersHeader} />
          <ChapterTimeline chapters={part.chapters} now={now} tint={tint} nextId={nextId} />
        </View>
      </Columns>
    </Screen>
  );
}

interface CoverProps {
  course: Course;
  title: string;
  /** The part's place in the course, from 1. */
  number: number;
  count: number;
  chapters: readonly Chapter[];
  /** How many of `chapters` there are to read: all but the glossary. */
  toRead: number;
  read: number;
}

function Cover({ course, title, number, count, chapters, toRead, read }: CoverProps) {
  const theme = useTheme();
  const layout = useLayout();
  const cards = chapters.reduce((sum, chapter) => sum + chapter.cardIds.length, 0);
  const stats = [
    { label: t.library.stats.chapters, value: faDigits(chapters.length) },
    { label: t.library.stats.cards, value: faDigits(cards) },
    // A part holding only the glossary has nothing to read: no reading progress to show.
    ...(toRead > 0 ? [{ label: t.library.stats.read, value: t.common.of(read, toRead) }] : []),
  ];
  return (
    <CourseCover
      course={course}
      radius={theme.radius.xxl}
      watermark={150}
      style={[styles.cover, theme.dark ? null : styles.coverShadow]}>
      <HeroChip label={course.title} glyph={course.kind === 'book' ? 'book-open-page-variant' : 'school'} />
      <View style={styles.titles}>
        <AppText variant="caption" weight="semibold" color="onHeroMuted">
          {t.library.partNumber(number, count)}
        </AppText>
        <AppText
          variant="display"
          weight="extrabold"
          color="onHero"
          bidi
          accessibilityRole="header"
          style={{ fontSize: scaled(layout, 25), lineHeight: scaled(layout, 40) }}>
          {title}
        </AppText>
      </View>
      {toRead > 0 ? (
        <ProgressBar value={read / toRead} tint={theme.colors.onHero} track="rgba(255, 255, 255, 0.2)" height={5} />
      ) : null}
      <CoverStats stats={stats} />
    </CourseCover>
  );
}

const styles = StyleSheet.create({
  cover: { padding: 22, gap: 16 },
  coverShadow: { boxShadow: '0 18px 36px rgba(20, 40, 28, 0.2), 0 2px 6px rgba(20, 40, 28, 0.1)' },
  titles: { gap: 2, marginTop: 20 },
  section: { gap: 10 },
});
