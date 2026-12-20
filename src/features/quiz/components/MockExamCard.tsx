import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { useChapterProgress } from '@/features/reader/hooks';
import { t } from '@/i18n/fa';
import { AppText, Button, Icon, IconTile, Pill, Surface } from '@/ui';

import { outOf20 } from '../grading';
import { useAttempts, useCreateExam } from '../hooks';
import { mockConfig, mockPlan } from '../mock';

interface MockExamCardProps {
  /** The volume's chapters. */
  chapterIds: readonly string[];
  /** The volume's scope (encoded): it marks the volume's mock exams. */
  scope: string;
  /** The volume's name, for the exam's title. */
  title: string;
}

/**
 * A volume's mock exam: the professor's kind of exam, tried at home, from the chapters read so
 * far. Picks up an unfinished one, and shows how the last one went.
 */
export function MockExamCard({ chapterIds, scope, title }: MockExamCardProps) {
  const catalog = useCatalog();
  const progress = useChapterProgress();
  const attempts = useAttempts();
  const create = useCreateExam();
  if (!progress.data || !attempts.data) return null;

  const plan = mockPlan(catalog, chapterIds, progress.data);
  const mine = attempts.data.filter((a) => a.mock === scope);
  const open = mine.find((a) => a.finishedAt === null);
  const last = mine.find((a) => a.finishedAt !== null && a.score !== null);

  const start = () =>
    Alert.alert(t.mock.confirmTitle, t.mock.confirmMessage(plan.count, plan.minutes), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.mock.go,
        onPress: () =>
          create.mutate(
            {
              config: mockConfig(plan, scope),
              title: t.mock.examTitle(title),
            },
            {
              onSuccess: (id) =>
                id &&
                router.push({
                  pathname: '/exam/[attemptId]',
                  params: { attemptId: id },
                }),
            },
          ),
      },
    ]);

  return (
    <Surface style={styles.card}>
      <View style={styles.row}>
        <IconTile icon="ribbon" tone="accent" size={46} />
        <View style={styles.flex}>
          <AppText weight="bold">{t.mock.title}</AppText>
          <AppText variant="caption" color="textMuted">
            {t.mock.about}
          </AppText>
        </View>
      </View>
      {open ? (
        <Button
          label={t.mock.resume}
          icon="play"
          onPress={() =>
            router.push({
              pathname: '/exam/[attemptId]',
              params: { attemptId: open.id },
            })
          }
        />
      ) : plan.count > 0 ? (
        <>
          <Button label={t.mock.start} icon="ribbon" variant="tonal" loading={create.isPending} onPress={start} />
          <AppText variant="caption" color="textMuted" align="center">
            {t.mock.plan(plan.count, plan.chapterIds.length, plan.minutes)}
          </AppText>
        </>
      ) : (
        <AppText variant="caption" color="textMuted">
          {t.mock.notYet}
        </AppText>
      )}
      {last?.score != null ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/exam/[attemptId]/result',
              params: { attemptId: last.id },
            })
          }
          accessibilityRole="button"
          style={({ pressed }) => [styles.last, { opacity: pressed ? 0.6 : 1 }]}>
          <AppText variant="caption" color="textMuted" style={styles.flex}>
            {t.mock.last}
          </AppText>
          <Pill label={t.exam.outOf20(outOf20(last.score))} tone={last.score >= 0.8 ? 'success' : last.score >= 0.5 ? 'warning' : 'danger'} />
          <Icon name="chevron-forward" size={16} color="textFaint" />
        </Pressable>
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  last: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
