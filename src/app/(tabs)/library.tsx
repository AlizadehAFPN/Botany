import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { useCardCounts } from '@/features/flashcards/hooks';
import { useChapterProgress } from '@/features/reader/hooks';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { AppText, EmptyState, Pill, ProgressBar, Screen, Surface } from '@/ui';

export default function LibraryScreen() {
  const now = useNow();
  return (
    <Screen tab title={t.library.title}>
      {catalog.courses.length === 0 ? (
        <EmptyState icon="library-outline" title={t.today.noContent} message={t.today.noContentMessage} />
      ) : (
        catalog.courses.map((course) => <CourseCard key={course.id} course={course} now={now} />)
      )}
    </Screen>
  );
}

function CourseCard({ course, now }: { course: Course; now: number }) {
  const progress = useChapterProgress();
  const counts = useCardCounts(course.chapterIds, now);
  const read = course.chapterIds.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  const chapters = catalog.chaptersOf(course.id);
  const questions = chapters.reduce((n, c) => n + c.questionIds.length, 0);

  return (
    <Surface
      accent={course.color}
      onPress={() => router.push({ pathname: '/course/[courseId]', params: { courseId: course.id } })}
      accessibilityLabel={course.title}
      style={styles.card}>
      <View style={styles.row}>
        <Pill label={t.courseKind[course.kind]} tone="primary" icon={course.kind === 'book' ? 'book' : 'school'} />
        {counts && counts.due > 0 ? <Pill label={t.library.due(counts.due)} tone="warning" icon="time" /> : null}
      </View>
      <AppText variant="title" weight="bold" bidi>
        {course.title}
      </AppText>
      {course.subtitle ? (
        <AppText variant="label" color="textMuted" bidi>
          {course.subtitle}
        </AppText>
      ) : null}
      <AppText variant="caption" color="textMuted">
        {[t.common.chapters(chapters.length), t.common.cards(counts?.total ?? 0), t.common.questions(questions)].join(t.common.sep)}
      </AppText>
      <View style={styles.progressRow}>
        <View style={styles.flex}>
          <ProgressBar value={chapters.length ? read / chapters.length : 0} color="accent" />
        </View>
        <AppText variant="caption" color="textMuted">
          {`${faDigits(read)}/${faDigits(chapters.length)} ${t.library.read}`}
        </AppText>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
});
