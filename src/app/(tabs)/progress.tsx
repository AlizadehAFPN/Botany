import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { GrowthBar } from '@/features/flashcards/components/GrowthBar';
import { RecallStats } from '@/features/flashcards/components/RecallStats';
import { useGrowth, useRecall, useTodayReviewStats } from '@/features/flashcards/hooks';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { courseArt } from '@/features/library/courseArt';
import { useAttempts } from '@/features/quiz/hooks';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { TabActions } from '@/features/shell/TabActions';
import { StudyFieldCard } from '@/features/stats/components/StudyFieldCard';
import { useExamAverage, useStreak } from '@/features/stats/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { outOf20 } from '@/features/quiz/grading';
import { faDigits, faPercent } from '@/lib/format';
import {
  AppText,
  Columns,
  columnWidth,
  Divider,
  EmptyState,
  Icon,
  IconTile,
  ListRow,
  Pill,
  PressableScale,
  ProgressBar,
  Screen,
  SectionHeader,
  StatTile,
  Surface,
  useLayout,
  useTheme,
} from '@/ui';

/**
 * Progress looks back: the streak and today's numbers, the study field of the last weeks, how
 * far the cards have grown, how far each course has been read, and how the exams went.
 */
export default function ProgressScreen() {
  const catalog = useCatalog();
  const now = useNow();
  const layout = useLayout();
  const wide = layout.size === 'expanded';

  if (catalog.totals.chapters === 0) {
    return (
      <Screen tab width={wide ? 'wide' : 'reading'} title={t.progress.title} accessory={<TabActions />}>
        <EmptyState
          glyph="sprout"
          title={t.today.noContent}
          message={t.today.noContentMessage}
          actionLabel={t.today.chooseCourses}
          onAction={() => router.push('/courses')}
        />
      </Screen>
    );
  }

  // The field shows more weeks the wider its card is; on a wide window it has half the page.
  const fieldWidth = wide ? (columnWidth(layout, 'wide') - layout.gutter) / 2 : columnWidth(layout, 'reading');
  return (
    <Screen tab width={wide ? 'wide' : 'reading'} title={t.progress.title} accessory={<TabActions />}>
      <Columns
        lead={
          <>
            <Summary now={now} />
            <StudyFieldCard now={now} width={fieldWidth} />
            <Cards now={now} />
          </>
        }>
        <Courses />
        {features.exams ? <Exams /> : null}
      </Columns>
    </Screen>
  );
}

/** The streak, and what was done today. */
function Summary({ now }: { now: number }) {
  const streak = useStreak(now) ?? 0;
  const today = useTodayReviewStats(now);
  const reviews = today.data?.reviews ?? 0;
  return (
    <View style={styles.stats}>
      <StatTile icon="flame" label={t.progress.streak} value={faDigits(streak)} tone="accent" />
      <StatTile glyph="cards" label={t.progress.reviewedToday} value={faDigits(reviews)} tone="primary" />
      <StatTile
        glyph="bullseye-arrow"
        label={t.progress.accuracy}
        value={reviews > 0 ? faPercent((today.data?.remembered ?? 0) / reviews) : '—'}
        tone="info"
      />
    </View>
  );
}

/** Every card in the library: how far they have grown and how much would be remembered now. */
function Cards({ now }: { now: number }) {
  const catalog = useCatalog();
  const chapterIds = catalog.allChapterIds();
  const growth = useGrowth(chapterIds);
  const recall = useRecall(chapterIds, now);
  if (!growth || growth.total === 0) return null;
  return (
    <>
      <SectionHeader title={t.progress.cards} subtitle={t.common.cards(growth.total)} />
      <Surface style={styles.group}>
        <GrowthBar counts={growth} />
        {recall && recall.seenAverage !== null ? (
          <>
            <Divider />
            <RecallStats estimate={recall} />
          </>
        ) : null}
      </Surface>
    </>
  );
}

function Courses() {
  const catalog = useCatalog();
  return (
    <>
      <SectionHeader title={t.progress.courses} />
      <Surface padding={0} style={styles.list}>
        {catalog.courses.map((course, i) => (
          <View key={course.id}>
            {i > 0 ? (
              <View style={styles.rule}>
                <Divider />
              </View>
            ) : null}
            <CourseRow course={course} />
          </View>
        ))}
      </Surface>
    </>
  );
}

/** One course: how much of it has been read, and how many of its cards are learned. */
function CourseRow({ course }: { course: Course }) {
  const theme = useTheme();
  const progress = useChapterProgress();
  const growth = useGrowth(course.chapterIds);
  const toRead = chaptersToRead(course.chapterIds);
  const total = toRead.length;
  const read = toRead.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  const art = courseArt(course);
  const details = [
    t.progress.chaptersRead(read, total),
    growth && growth.total > 0 ? t.progress.cardsLearned(growth.grown, growth.total) : null,
  ].filter(Boolean);

  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/course/[courseId]', params: { courseId: course.id } })}
      pressedScale={0.985}
      accessibilityRole="button"
      accessibilityLabel={`${course.title}، ${details.join(t.common.sep)}`}
      style={styles.row}>
      <CourseEmblem course={course} size={46} />
      <View style={styles.text}>
        <AppText weight="semibold" numberOfLines={1} bidi>
          {course.title}
        </AppText>
        <ProgressBar value={total ? read / total : 0} tint={theme.dark ? art.onDark : art.onLight} height={5} />
        {details.map((line) => (
          <AppText key={line} variant="caption" color="textMuted">
            {line}
          </AppText>
        ))}
      </View>
      <Icon name="chevron-forward" size={17} color="textFaint" />
    </PressableScale>
  );
}

/** How the last exams went; the row opens the exams tab, where each one is. */
function Exams() {
  const attempts = useAttempts();
  const average = useExamAverage();
  const finished = attempts.data?.filter((a) => a.finishedAt !== null).length ?? 0;
  return (
    <>
      <SectionHeader title={t.progress.exams} />
      <Surface padding={0} style={styles.examRow}>
        <ListRow
          title={t.progress.examAverage}
          subtitle={finished > 0 ? t.progress.examCount(finished) : t.progress.noExams}
          leading={<IconTile icon="ribbon" tone="info" />}
          trailing={
            average.data != null ? (
              // A pill keeps to the top of its row; the box centres it on the row's two lines.
              <View>
                <Pill label={t.exam.outOf20(outOf20(average.data))} tone="info" />
              </View>
            ) : undefined
          }
          onPress={() => router.navigate('/exams')}
        />
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10 },
  group: { gap: 12 },
  list: { paddingVertical: 4 },
  rule: { marginStart: 74 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 12 },
  text: { flex: 1, gap: 4 },
  examRow: { paddingHorizontal: 14, paddingVertical: 2 },
});
