import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { useInvalidateProgress } from '@/db/queries';
import { t } from '@/i18n/fa';
import { faClock } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { AppText, Button, columnWidth, Icon, lowered, Pill, ProgressBar, Screen, useLayout, useTheme } from '@/ui';

import { grade, isAnswered, keyOf } from '../grading';
import { finishAttempt, saveAnswer } from '../storage';
import type { Attempt, QuizItem, QuizResponse } from '../types';
import { QuizItemView } from './QuizItemView';

/**
 * Whether an answer is given in steps and waits for a button before it counts (in an exam that
 * shows right and wrong at once): a choice with more than one right option, or a written answer
 * marked point by point against its key.
 */
function waitsForSubmit(item: QuizItem): boolean {
  return (item.kind === 'choice' && item.correct.length > 1) || keyOf(item) !== null;
}

export function ExamRunner({ attempt }: { attempt: Attempt }) {
  const db = useSQLiteContext();
  const invalidate = useInvalidateProgress();
  const theme = useTheme();
  const layout = useLayout();
  // A tablet on its side is wide and low: there the question sits beside its answers, and the buttons are as wide as one of the two.
  const sideBySide = layout.size === 'expanded' && layout.width > layout.height;
  const total = attempt.items.length;
  const immediate = attempt.config.feedback === 'immediate';

  const [responses, setResponses] = useState(
    () => new Map<number, QuizResponse | null>([...attempt.answers].map(([pos, a]) => [pos, a.response])),
  );
  // In immediate-feedback exams, a submitted answer is locked and shows its result.
  const [submitted, setSubmitted] = useState(() => new Set(immediate ? attempt.answers.keys() : []));
  const [position, setPosition] = useState(() => {
    const firstOpen = attempt.items.findIndex((_, i) => !attempt.answers.has(i));
    return firstOpen === -1 ? 0 : firstOpen;
  });
  const finishing = useRef(false);

  const deadline = attempt.config.timeLimit > 0 ? attempt.startedAt + attempt.config.timeLimit * 60_000 : null;
  const [remaining, setRemaining] = useState(() => (deadline ? deadline - Date.now() : null));

  const item = attempt.items[position];
  const response = responses.get(position) ?? null;
  const locked = submitted.has(position);

  const persist = (pos: number, value: QuizResponse | null) =>
    saveAnswer(db, attempt.id, pos, attempt.items[pos], value, Date.now()).catch((e) => console.warn('Failed to save answer', e));

  const finish = async () => {
    if (finishing.current) return;
    finishing.current = true;
    // In immediate mode an answer given in steps is only saved on "submit"; keep it anyway.
    if (immediate) {
      const pending = [...responses].filter(([pos, value]) => !submitted.has(pos) && isAnswered(value));
      await Promise.all(pending.map(([pos, value]) => persist(pos, value)));
    }
    await finishAttempt(db, attempt.id, Date.now());
    // The cache is refreshed when this screen unmounts (see below).
    router.replace({ pathname: '/exam/[attemptId]/result', params: { attemptId: attempt.id } });
  };

  // Answers are saved as you go without touching the query cache; refresh the
  // cached lists (and this attempt) however the screen is left.
  useEffect(() => () => void invalidate(), [invalidate]);

  // Countdown for timed exams; finishes automatically at zero.
  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => {
      const left = deadline - Date.now();
      setRemaining(left);
      if (left <= 0) {
        clearInterval(timer);
        Alert.alert(t.exam.timeUp);
        void finish();
      }
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);

  const submit = (pos: number, value: QuizResponse) => {
    setSubmitted((s) => new Set(s).add(pos));
    const outcome = grade(attempt.items[pos], value);
    if (outcome === 'correct') haptics.success();
    else if (outcome !== 'partial') haptics.error();
    void persist(pos, value);
  };

  const onChange = (value: QuizResponse) => {
    if (locked) return;
    setResponses((r) => new Map(r).set(position, value));
    if (!immediate) {
      haptics.tap();
      void persist(position, value);
      return;
    }
    // Single-answer questions are submitted on tap; answers given in steps wait for the button.
    if (!waitsForSubmit(item)) submit(position, value);
    else haptics.tap();
  };

  const unanswered = attempt.items.filter((_, i) => !isAnswered(responses.get(i))).length;

  const confirmFinish = () => {
    if (unanswered === 0) {
      void finish();
      return;
    }
    Alert.alert(t.exam.finishConfirmTitle, t.exam.finishConfirmMessage(unanswered), [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.exam.finish, style: 'destructive', onPress: () => void finish() },
    ]);
  };

  const confirmLeave = () =>
    Alert.alert(t.exam.leaveTitle, t.exam.leaveMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.exam.leave, onPress: () => router.back() },
    ]);

  const isLast = position === total - 1;
  const needsSubmit = immediate && !locked && waitsForSubmit(item);

  const footer = (
    <View style={[styles.footer, sideBySide ? { width: (columnWidth(layout, 'wide') - layout.gutter) / 2 } : null]}>
      <Button
        label={t.common.previous}
        variant="outline"
        icon="chevron-back"
        disabled={position === 0}
        onPress={() => setPosition((p) => p - 1)}
      />
      <View style={styles.flex}>
        {needsSubmit ? (
          <Button
            label={keyOf(item) ? t.exam.submitMarks : t.exam.submit}
            disabled={!isAnswered(response)}
            onPress={() => response && submit(position, response)}
            fullWidth
          />
        ) : isLast ? (
          <Button label={t.exam.finish} icon="flag" onPress={confirmFinish} fullWidth />
        ) : (
          <Button
            label={t.common.next}
            variant={immediate && !locked ? 'tonal' : 'primary'}
            onPress={() => setPosition((p) => p + 1)}
            fullWidth
          />
        )}
      </View>
    </View>
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: attempt.title,
          gestureEnabled: false,
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={confirmLeave} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.common.close}>
              <Icon name="close" size={24} />
            </Pressable>
          ),
          headerRight: () =>
            isLast ? null : (
              <Pressable onPress={confirmFinish} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.exam.finish}>
                <AppText weight="bold" color="primary">
                  {t.exam.finish}
                </AppText>
              </Pressable>
            ),
        }}
      />
      {/* On a tall tablet window the question starts a little lower, like a flashcard does. */}
      <Screen bottomInset width={sideBySide ? 'wide' : 'reading'} footer={footer} contentStyle={{ paddingTop: lowered(layout) }}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <Pill label={t.exam.questionOf(position + 1, total)} tone="primary" />
          </View>
          {remaining !== null ? (
            <View style={[styles.timer, { backgroundColor: remaining < 60_000 ? theme.colors.dangerSoft : theme.colors.surfaceMuted }]}>
              <Icon name="time-outline" size={15} color={remaining < 60_000 ? 'danger' : 'textMuted'} />
              <AppText variant="label" weight="bold" tabular color={remaining < 60_000 ? 'danger' : 'text'}>
                {faClock(remaining)}
              </AppText>
            </View>
          ) : null}
        </View>
        <ProgressBar value={(total - unanswered) / total} height={7} />
        <QuizItemView
          key={position}
          item={item}
          response={response}
          onChange={onChange}
          mode={locked ? 'feedback' : 'answering'}
          sideBySide={sideBySide}
        />
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  footer: { flexDirection: 'row', gap: 10, alignItems: 'center', alignSelf: 'center', width: '100%' },
});
