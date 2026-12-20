import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { queryKeys } from '@/db/queries';
import { OutcomePill, QuizItemView } from '@/features/quiz/components/QuizItemView';
import { outOf20, scoreAnswers } from '@/features/quiz/grading';
import { useRetryMistakes } from '@/features/quiz/hooks';
import { loadAttempt } from '@/features/quiz/storage';
import type { Attempt, Outcome } from '@/features/quiz/types';
import { t } from '@/i18n/fa';
import { faDate, faDigits, faNumber } from '@/lib/format';
import {
  AppText,
  Button,
  EmptyState,
  HeroCard,
  Loading,
  Screen,
  SectionHeader,
  SegmentedControl,
  SunDial,
  Surface,
  useTheme,
  type ColorName,
} from '@/ui';

type Filter = 'all' | 'mistakes';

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
          <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
        </Screen>
      )}
    </>
  );
}

function Result({ attempt }: { attempt: Attempt }) {
  const theme = useTheme();
  const retry = useRetryMistakes();
  const outcomes: Outcome[] = attempt.items.map((_, i) => attempt.answers.get(i)?.outcome ?? 'skipped');
  const result = scoreAnswers(attempt.items, (i) => attempt.answers.get(i)?.response);
  const mistakes = outcomes.filter((o) => o !== 'correct').length;
  // After an exam the mistakes are what is worth reading again: one tap leaves only them.
  const [filter, setFilter] = useState<Filter>('all');
  const canFilter = mistakes > 0 && mistakes < outcomes.length;
  const shown = attempt.items.map((item, i) => ({ item, i })).filter(({ i }) => !canFilter || filter === 'all' || outcomes[i] !== 'correct');
  const parts: { outcome: Outcome; color: ColorName }[] = [
    { outcome: 'correct', color: 'success' },
    { outcome: 'partial', color: 'warning' },
    { outcome: 'wrong', color: 'danger' },
    { outcome: 'skipped', color: 'borderStrong' },
  ];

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
      <HeroCard pattern="rings" seed={3} style={styles.hero}>
        <SunDial value={result.ratio} size={148} color={theme.colors.accentBright} trackColor="rgba(255, 255, 255, 0.22)" rays={40} weight={3}>
          {/* Graded out of 20, as the exam itself is. */}
          <AppText variant="display" weight="extrabold" color="onHero">
            {faNumber(outOf20(result.ratio), 2)}
          </AppText>
          <AppText variant="caption" weight="bold" color="onHeroMuted">
            {t.exam.ofTwenty}
          </AppText>
        </SunDial>
        <AppText variant="title" weight="bold" color="onHero" bidi align="center">
          {attempt.title}
        </AppText>
        <AppText variant="caption" color="onHeroMuted">
          {faDate(attempt.finishedAt ?? attempt.startedAt)}
        </AppText>
        {mistakes === 0 ? (
          <AppText weight="medium" color="onHero" align="center">
            {t.result.perfect}
          </AppText>
        ) : null}
      </HeroCard>

      <Surface style={styles.breakdown}>
        <View style={[styles.bar, { backgroundColor: theme.colors.surfaceMuted }]}>
          {parts.map((part) =>
            result.counts[part.outcome] > 0 ? (
              <View
                key={part.outcome}
                style={[styles.barPart, { flex: result.counts[part.outcome], backgroundColor: theme.colors[part.color] }]}
              />
            ) : null,
          )}
        </View>
        <View style={styles.stats}>
          {parts.map((part) => (
            <View key={part.outcome} style={styles.flex}>
              <View style={styles.statValue}>
                <View style={[styles.dot, { backgroundColor: theme.colors[part.color] }]} />
                <AppText variant="title" weight="extrabold">
                  {faDigits(result.counts[part.outcome])}
                </AppText>
              </View>
              <AppText variant="caption" color="textMuted">
                {t.exam.outcome[part.outcome]}
              </AppText>
            </View>
          ))}
        </View>
      </Surface>

      <SectionHeader title={t.result.review} />
      {canFilter ? (
        <SegmentedControl
          options={[
            { value: 'all', label: t.result.filterAll(outcomes.length) },
            { value: 'mistakes', label: t.result.filterMistakes(mistakes) },
          ]}
          value={filter}
          onChange={setFilter}
        />
      ) : null}
      {shown.map(({ item, i }) => {
        // A keyed answer's points («۳ از ۴ نکته») head its key, below.
        const response = attempt.answers.get(i)?.response ?? null;
        return (
          <Surface key={i} style={styles.item}>
            <View style={styles.itemHeader}>
              <AppText variant="label" weight="bold" color="textMuted" style={styles.flex}>
                {t.exam.questionOf(i + 1, attempt.items.length)}
              </AppText>
              <OutcomePill outcome={outcomes[i]} />
            </View>
            <QuizItemView item={item} response={response} mode="review" />
          </Surface>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { flexDirection: 'row', gap: 10 },
  hero: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  breakdown: { gap: 14 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  barPart: { minWidth: 5, borderRadius: 2 },
  stats: { flexDirection: 'row', gap: 8 },
  statValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  item: { gap: 12 },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
