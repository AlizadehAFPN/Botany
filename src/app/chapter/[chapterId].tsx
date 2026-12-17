import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import { encodeScope } from '@/catalog/scope';
import { useNow } from '@/db/queries';
import { useCardCounts } from '@/features/flashcards/hooks';
import { defaultExamConfig, useCreateExam } from '@/features/quiz/hooks';
import { useChapterProgress, useMarkChapterOpened, useSetChapterCompleted } from '@/features/reader/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDigits } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useSettings } from '@/settings/store';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, Button, Divider, EmptyState, Icon, ListRow, Pill, Screen, Surface } from '@/ui';

export default function ChapterScreen() {
  const { chapterId } = useLocalSearchParams<{ chapterId: string }>();
  const chapter = catalog.chapter(chapterId);
  const course = chapter ? catalog.course(chapter.courseId) : undefined;
  const part = chapter ? catalog.partOf(chapter.id) : undefined;
  const textScale = useSettings((s) => s.textScale);
  const now = useNow();
  const counts = useCardCounts(chapter ? [chapter.id] : [], now);
  const progress = useChapterProgress();
  const { mutate: markOpened } = useMarkChapterOpened();
  const setCompleted = useSetChapterCompleted();
  const createExam = useCreateExam();

  useEffect(() => {
    if (chapter) markOpened(chapter.id);
  }, [chapter, markOpened]);

  if (!chapter) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} />
      </Screen>
    );
  }

  const done = progress.data?.get(chapter.id)?.completedAt != null;
  const siblings = course?.chapterIds ?? [];
  const next = catalog.chapter(siblings[siblings.indexOf(chapter.id) + 1] ?? '');
  const hasCards = chapter.cardIds.length > 0;
  const hasQuiz = features.exams && (chapter.questionIds.length > 0 || hasCards);

  const toggleDone = () => {
    if (!done) haptics.success();
    setCompleted.mutate({ chapterId: chapter.id, completed: !done });
  };

  const startQuiz = () => {
    createExam.mutate(
      {
        config: defaultExamConfig([chapter.id], { timeLimit: 0, feedback: 'immediate' }),
        title: t.exams.titleFor(chapter.title),
      },
      {
        onSuccess: (id) => {
          if (id) router.push({ pathname: '/exam/[attemptId]', params: { attemptId: id } });
        },
      },
    );
  };

  const footer =
    hasCards || hasQuiz ? (
      <View style={styles.footer}>
        {hasCards ? (
          <Button
            label={counts && counts.due > 0 ? `${t.chapter.flashcards} (${faDigits(counts.due)})` : t.chapter.flashcards}
            icon="albums"
            onPress={() =>
              router.push({
                pathname: '/review',
                params: { scope: encodeScope({ type: 'chapter', id: chapter.id }), mode: 'due' },
              })
            }
            style={styles.flex}
          />
        ) : null}
        {hasQuiz ? (
          <Button
            label={t.chapter.quiz}
            icon="checkbox"
            variant="tonal"
            loading={createExam.isPending}
            onPress={startQuiz}
            style={styles.flex}
          />
        ) : null}
      </View>
    ) : undefined;

  return (
    <Screen bottomInset footer={footer}>
      <Stack.Screen options={{ title: course?.title ?? t.common.chapter }} />
      <View style={styles.header}>
        <View style={styles.badges}>
          <Pill label={chapterLabel(chapter)} tone="primary" />
          {part ? (
            <AppText variant="caption" color="textMuted" bidi style={styles.flex}>
              {part.title}
            </AppText>
          ) : null}
        </View>
        <AppText variant="headline" weight="bold" bidi scale={textScale}>
          {chapter.title}
        </AppText>
      </View>

      {chapter.summary.length > 0 ? (
        <RichContent blocks={chapter.summary} scale={textScale} />
      ) : (
        <AppText color="textMuted">{t.chapter.noSummary}</AppText>
      )}

      <Divider />
      <Button
        label={done ? t.chapter.markedRead : t.chapter.markRead}
        icon={done ? 'checkmark-circle' : 'checkmark-circle-outline'}
        variant={done ? 'tonal' : 'outline'}
        onPress={toggleDone}
        fullWidth
      />
      {next ? (
        <Surface onPress={() => router.replace({ pathname: '/chapter/[chapterId]', params: { chapterId: next.id } })}>
          <ListRow
            title={next.title}
            subtitle={t.chapter.nextChapter}
            leading={<Icon name="arrow-forward-circle" color="primary" />}
            chevron
            bidi
          />
        </Surface>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 6 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footer: { flexDirection: 'row', gap: 10 },
});
