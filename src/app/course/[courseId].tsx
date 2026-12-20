import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { encodeScope } from '@/catalog/scope';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { useAskFocus } from '@/features/ask/focus';
import { GrowthBar } from '@/features/flashcards/components/GrowthBar';
import { RecallStats } from '@/features/flashcards/components/RecallStats';
import { useGrowth, useRecall } from '@/features/flashcards/hooks';
import { ChapterTimeline } from '@/features/library/components/ChapterTimeline';
import { CourseCover, CoverStats } from '@/features/library/components/CourseCover';
import { PartList } from '@/features/library/components/PartList';
import { StudyActions } from '@/features/library/components/StudyActions';
import { courseArt } from '@/features/library/courseArt';
import { NextReadingCard } from '@/features/reader/components/NextReadingCard';
import { useChapterProgress, useNextReading } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { RichContent } from '@/ui/rich/RichContent';
import {
  AppText,
  Columns,
  Divider,
  EmptyState,
  HeroChip,
  ProgressBar,
  scaled,
  Screen,
  SectionHeader,
  Surface,
  useLayout,
  useTheme,
} from '@/ui';

export default function CourseScreen() {
  const catalog = useCatalog();
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const course = catalog.course(courseId);
  const now = useNow();
  const theme = useTheme();
  const layout = useLayout();
  const progress = useChapterProgress();
  // The chapter the page sends the reader to: the same one on the card and on the stem.
  const nextId = useNextReading(courseId)?.chapterId;
  useAskFocus(course ? { kind: 'course', courseId: course.id } : null);

  if (!course) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
      </Screen>
    );
  }

  const art = courseArt(course);
  const tint = theme.dark ? art.onDark : art.onLight;
  const read = chaptersToRead(course.chapterIds).filter((id) => progress.data?.get(id)?.completedAt != null);

  const wide = layout.size === 'expanded';
  // A course in several parts lists its parts, each opening its own page. With one part (or none)
  // a list of one row would only be a tap in the way: its chapters stand here.
  const contents =
    course.parts.length > 1 ? (
      <View style={styles.section}>
        <SectionHeader title={t.library.partsHeader} subtitle={t.common.chapters(course.chapterIds.length)} />
        <PartList courseId={course.id} parts={catalog.partsOf(course.id)} now={now} tint={tint} />
      </View>
    ) : (
      <View style={styles.section}>
        <SectionHeader title={t.library.chaptersHeader} subtitle={course.parts[0]?.title} />
        <ChapterTimeline chapters={catalog.chaptersOf(course.id)} now={now} tint={tint} nextId={nextId} />
      </View>
    );
  const details = (
    <>
      <Growth course={course} now={now} tint={tint} />
      {course.description.length > 0 ? (
        <>
          <SectionHeader title={t.library.about} />
          <Surface>
            <RichContent blocks={course.description} compact />
          </Surface>
        </>
      ) : null}
    </>
  );

  // On a wide window the course (cover, actions, progress) stands beside its contents; on a
  // narrow one the contents come right after the actions and the chapter to read next, before
  // the progress and the description.
  return (
    <Screen bottomInset width={wide ? 'wide' : 'reading'}>
      <Stack.Screen options={{ title: '' }} />
      <Columns
        weights={[5, 6]}
        lead={
          <>
            <Cover course={course} read={read.length} />
            <StudyActions
              chapterIds={course.chapterIds}
              scope={encodeScope({ type: 'course', id: course.id })}
              now={now}
              examLabel={t.library.examCourse}
            />
            <NextReadingCard courseId={course.id} />
            {wide ? details : null}
          </>
        }>
        {contents}
        {wide ? null : details}
      </Columns>
    </Screen>
  );
}

function Cover({ course, read }: { course: Course; read: number }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const layout = useLayout();
  const total = chaptersToRead(course.chapterIds).length;
  const cards = catalog.cardsIn(course.chapterIds).length;
  const stats = [
    { label: t.library.stats.chapters, value: faDigits(course.chapterIds.length) },
    { label: t.library.stats.cards, value: faDigits(cards) },
    { label: t.library.stats.read, value: t.common.of(read, total) },
  ];
  return (
    <CourseCover
      course={course}
      radius={theme.radius.xxl}
      watermark={170}
      style={[styles.cover, theme.dark ? null : styles.coverShadow]}>
      <HeroChip label={t.courseKind[course.kind]} glyph={course.kind === 'book' ? 'book-open-page-variant' : 'school'} />
      <View style={styles.titles}>
        <AppText
          variant="display"
          weight="extrabold"
          color="onHero"
          bidi
          accessibilityRole="header"
          style={{ fontSize: scaled(layout, 29), lineHeight: scaled(layout, 46) }}>
          {course.title}
        </AppText>
        {course.subtitle ? (
          <AppText color="onHeroMuted" bidi>
            {course.subtitle}
          </AppText>
        ) : null}
        {course.source ? (
          <AppText variant="caption" color="onHeroMuted">
            {`${t.library.source}: ${course.source}`}
          </AppText>
        ) : null}
      </View>
      <ProgressBar value={total ? read / total : 0} tint={theme.colors.onHero} track="rgba(255, 255, 255, 0.2)" height={5} />
      <CoverStats stats={stats} />
    </CourseCover>
  );
}

function Growth({ course, now, tint }: { course: Course; now: number; tint: string }) {
  const growth = useGrowth(course.chapterIds);
  const recall = useRecall(course.chapterIds, now);
  if (!growth || growth.total === 0) return null;
  return (
    <Surface style={styles.growth}>
      <AppText weight="bold">{t.growth.title}</AppText>
      <GrowthBar counts={growth} tint={tint} />
      {recall && recall.seenAverage !== null ? (
        <>
          <Divider />
          <RecallStats estimate={recall} tint={tint} />
        </>
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  cover: { padding: 22, gap: 16 },
  coverShadow: { boxShadow: '0 18px 36px rgba(20, 40, 28, 0.2), 0 2px 6px rgba(20, 40, 28, 0.1)' },
  titles: { gap: 2, marginTop: 26 },
  growth: { gap: 12 },
  section: { gap: 10 },
});
