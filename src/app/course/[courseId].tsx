import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { chapterBadge } from '@/catalog/labels';
import { encodeScope } from '@/catalog/scope';
import type { Chapter } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { useCardCounts } from '@/features/flashcards/hooks';
import { useChapterProgress } from '@/features/reader/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDigits } from '@/lib/format';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, Button, Divider, EmptyState, Icon, ListRow, Pill, Screen, SectionHeader, Surface, useTheme } from '@/ui';

export default function CourseScreen() {
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const course = catalog.course(courseId);
  const now = useNow();
  const counts = useCardCounts(course?.chapterIds ?? [], now);

  if (!course) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} />
      </Screen>
    );
  }
  const parts = catalog.partsOf(course.id);
  const scope = encodeScope({ type: 'course', id: course.id });

  return (
    <Screen bottomInset>
      <Stack.Screen options={{ title: course.title }} />
      <View style={styles.header}>
        <Pill label={t.courseKind[course.kind]} tone="primary" />
        <AppText variant="headline" weight="bold" bidi>
          {course.title}
        </AppText>
        {course.subtitle ? (
          <AppText color="textMuted" bidi>
            {course.subtitle}
          </AppText>
        ) : null}
        {course.source ? (
          <AppText variant="caption" color="textMuted">
            {`${t.library.source}: ${course.source}`}
          </AppText>
        ) : null}
      </View>
      {course.description.length > 0 ? <RichContent blocks={course.description} compact /> : null}

      <View style={styles.actions}>
        <Button
          label={counts && counts.due > 0 ? `${t.library.reviewCourse} (${faDigits(counts.due)})` : t.library.reviewCourse}
          icon="albums"
          onPress={() => router.push({ pathname: '/review', params: { scope, mode: 'due' } })}
          style={styles.flex}
        />
        {features.exams ? (
          <Button
            label={t.library.examCourse}
            icon="checkbox"
            variant="tonal"
            onPress={() => router.push({ pathname: '/exam/new', params: { scope } })}
            style={styles.flex}
          />
        ) : null}
      </View>

      {parts.map((part, p) => (
        <View key={part.title ?? p} style={styles.part}>
          <SectionHeader title={part.title ?? t.library.chaptersHeader} />
          <Surface padding={0} style={styles.list}>
            {part.chapters.map((chapter, i) => (
              <View key={chapter.id}>
                {i > 0 ? <Divider /> : null}
                <ChapterRow chapter={chapter} now={now} />
              </View>
            ))}
          </Surface>
        </View>
      ))}
    </Screen>
  );
}

function ChapterRow({ chapter, now }: { chapter: Chapter; now: number }) {
  const theme = useTheme();
  const progress = useChapterProgress();
  const counts = useCardCounts([chapter.id], now);
  const done = progress.data?.get(chapter.id)?.completedAt != null;
  const meta = [
    chapter.cardIds.length ? t.common.cards(chapter.cardIds.length) : null,
    chapter.questionIds.length ? t.common.questions(chapter.questionIds.length) : null,
  ]
    .filter(Boolean)
    .join(t.common.sep);

  return (
    <View style={styles.rowPad}>
      <ListRow
        title={chapter.title}
        subtitle={meta || undefined}
        bidi
        onPress={() => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId: chapter.id } })}
        leading={
          <View
            style={[
              styles.number,
              { backgroundColor: done ? theme.colors.accent : theme.colors.surfaceMuted, borderRadius: theme.radius.sm },
            ]}>
            {done ? (
              <Icon name="checkmark" size={18} tint={theme.colors.surface} />
            ) : (
              <AppText variant="label" weight="bold" color="textMuted">
                {chapterBadge(chapter)}
              </AppText>
            )}
          </View>
        }
        trailing={counts && counts.due > 0 ? <Pill label={t.library.due(counts.due)} tone="warning" /> : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 4 },
  actions: { flexDirection: 'row', gap: 10 },
  list: { paddingVertical: 4 },
  rowPad: { paddingHorizontal: 14 },
  part: { gap: 8 },
  number: { minWidth: 34, height: 34, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
