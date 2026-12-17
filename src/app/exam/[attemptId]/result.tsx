import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, View } from 'react-native';

import { queryKeys } from '@/db/queries';
import { OutcomePill, QuizItemView } from '@/features/quiz/components/QuizItemView';
import { score } from '@/features/quiz/grading';
import { useRetryMistakes } from '@/features/quiz/hooks';
import { loadAttempt } from '@/features/quiz/storage';
import type { Attempt, Outcome } from '@/features/quiz/types';
import { t } from '@/i18n/fa';
import { faDate, faDigits, faPercent } from '@/lib/format';
import { AppText, Button, EmptyState, Loading, Screen, SectionHeader, StatTile, Surface, useTheme } from '@/ui';

export default function ResultScreen() {
  const { attemptId } = useLocalSearchParams<{ attemptId: string }>();
  const db = useSQLiteContext();
  const attempt = useQuery({
    queryKey: queryKeys.attempt(attemptId),
    queryFn: () => loadAttempt(db, attemptId),
    refetchOnMount: 'always',
  });

  return (
    <>
      <Stack.Screen options={{ title: t.result.title }} />
      {!attempt.isFetchedAfterMount ? (
        <Loading />
      ) : attempt.data ? (
        <Result attempt={attempt.data} />
      ) : (
        <Screen bottomInset>
          <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} />
        </Screen>
      )}
    </>
  );
}

function Result({ attempt }: { attempt: Attempt }) {
  const theme = useTheme();
  const retry = useRetryMistakes();
  const outcomes: Outcome[] = attempt.items.map((_, i) => attempt.answers.get(i)?.outcome ?? 'skipped');
  const result = score(outcomes);
  const mistakes = outcomes.filter((o) => o !== 'correct').length;
  const color = result.ratio >= 0.8 ? 'success' : result.ratio >= 0.5 ? 'warning' : 'danger';

  const retryMistakes = () =>
    retry.mutate(
      { attempt, title: t.exams.retryTitle(attempt.title) },
      {
        onSuccess: (id) => {
          if (id) router.replace({ pathname: '/exam/[attemptId]', params: { attemptId: id } });
        },
      },
    );

  return (
    <Screen
      bottomInset
      footer={
        <View style={styles.footer}>
          {mistakes > 0 ? (
            <Button
              label={`${t.result.retryMistakes} (${faDigits(mistakes)})`}
              icon="refresh"
              loading={retry.isPending}
              onPress={retryMistakes}
              style={styles.flex}
            />
          ) : null}
          <Button
            label={t.result.newExam}
            icon="add"
            variant={mistakes > 0 ? 'tonal' : 'primary'}
            onPress={() => router.replace('/exam/new')}
            style={styles.flex}
          />
        </View>
      }>
      <Surface style={styles.hero}>
        <AppText variant="label" color="textMuted" bidi align="center">
          {attempt.title}
        </AppText>
        <View style={[styles.scoreCircle, { borderColor: theme.colors[color] }]}>
          <AppText variant="display" weight="bold" color={color}>
            {faPercent(result.ratio)}
          </AppText>
        </View>
        <AppText variant="caption" color="textMuted">
          {faDate(attempt.finishedAt ?? attempt.startedAt)}
        </AppText>
        {mistakes === 0 ? (
          <AppText weight="medium" color="success" align="center">
            {t.result.perfect}
          </AppText>
        ) : null}
      </Surface>

      <View style={styles.stats}>
        <StatTile icon="checkmark-circle" label={t.exam.outcome.correct} value={faDigits(result.counts.correct)} color="success" />
        <StatTile icon="contrast" label={t.exam.outcome.partial} value={faDigits(result.counts.partial)} color="warning" />
        <StatTile icon="close-circle" label={t.exam.outcome.wrong} value={faDigits(result.counts.wrong)} color="danger" />
        <StatTile icon="ellipse-outline" label={t.exam.outcome.skipped} value={faDigits(result.counts.skipped)} color="textMuted" />
      </View>

      <SectionHeader title={t.result.review} />
      {attempt.items.map((item, i) => (
        <Surface key={i} style={styles.item}>
          <View style={styles.itemHeader}>
            <AppText variant="label" weight="bold" color="textMuted" style={styles.flex}>
              {t.exam.questionOf(i + 1, attempt.items.length)}
            </AppText>
            <OutcomePill outcome={outcomes[i]} />
          </View>
          <QuizItemView item={item} response={attempt.answers.get(i)?.response ?? null} mode="review" />
        </Surface>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  hero: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  scoreCircle: {
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: { flexDirection: 'row', gap: 8 },
  item: { gap: 12 },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
