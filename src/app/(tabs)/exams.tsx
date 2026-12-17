import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { useAttempts, useDeleteAttempt } from '@/features/quiz/hooks';
import type { AttemptSummary } from '@/features/quiz/types';
import { t } from '@/i18n/fa';
import { faDate, faPercent } from '@/lib/format';
import { AppText, Button, Divider, EmptyState, Icon, ListRow, Pill, Screen, SectionHeader, Surface, useTheme } from '@/ui';

export default function ExamsScreen() {
  const theme = useTheme();
  const attempts = useAttempts();
  const deleteAttempt = useDeleteAttempt();
  const open = attempts.data?.filter((a) => a.finishedAt === null) ?? [];
  const finished = attempts.data?.filter((a) => a.finishedAt !== null) ?? [];
  const hasContent = catalog.totals.cards + catalog.totals.questions > 0;

  const confirmDelete = (attempt: AttemptSummary) => {
    Alert.alert(t.exams.deleteTitle, t.exams.deleteMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.common.delete, style: 'destructive', onPress: () => deleteAttempt.mutate(attempt.id) },
    ]);
  };

  return (
    <Screen tab title={t.exams.title}>
      <Surface tone="primarySoft" style={styles.hero}>
        <View style={styles.heroRow}>
          <View style={[styles.heroIcon, { backgroundColor: theme.colors.primary }]}>
            <Icon name="create" size={22} tint={theme.colors.onPrimary} />
          </View>
          <View style={styles.flex}>
            <AppText variant="title" weight="bold">
              {t.exams.newExam}
            </AppText>
            <AppText variant="label" color="textMuted">
              {t.exams.newExamHint}
            </AppText>
          </View>
        </View>
        <Button
          label={t.exams.newExam}
          icon="add"
          size="lg"
          disabled={!hasContent}
          onPress={() => router.push('/exam/new')}
        />
      </Surface>

      {open.length > 0 ? (
        <>
          <SectionHeader title={t.exams.inProgress} />
          <AttemptList attempts={open} onLongPress={confirmDelete} />
        </>
      ) : null}

      <SectionHeader title={t.exams.history} />
      {finished.length > 0 ? (
        <>
          <AttemptList attempts={finished} onLongPress={confirmDelete} />
          <AppText variant="caption" color="textFaint" align="center">
            {t.exams.deleteHint}
          </AppText>
        </>
      ) : (
        <EmptyState icon="document-text-outline" title={t.exams.noHistory} />
      )}
    </Screen>
  );
}

function AttemptList({
  attempts,
  onLongPress,
}: {
  attempts: AttemptSummary[];
  onLongPress: (attempt: AttemptSummary) => void;
}) {
  return (
    <Surface padding={0} style={styles.list}>
      {attempts.map((attempt, i) => (
        <View key={attempt.id}>
          {i > 0 ? <Divider /> : null}
          <AttemptRow attempt={attempt} onLongPress={() => onLongPress(attempt)} />
        </View>
      ))}
    </Surface>
  );
}

function AttemptRow({ attempt, onLongPress }: { attempt: AttemptSummary; onLongPress: () => void }) {
  const finished = attempt.finishedAt !== null;
  const open = () =>
    finished
      ? router.push({ pathname: '/exam/[attemptId]/result', params: { attemptId: attempt.id } })
      : router.push({ pathname: '/exam/[attemptId]', params: { attemptId: attempt.id } });

  return (
    <View style={styles.rowPad}>
      <ListRow
        title={attempt.title}
        subtitle={
          finished ? faDate(attempt.finishedAt ?? attempt.startedAt) : t.exams.answered(attempt.answeredCount, attempt.total)
        }
        bidi
        onPress={open}
        onLongPress={onLongPress}
        leading={<Icon name={finished ? 'document-text' : 'hourglass'} color={finished ? 'primary' : 'warning'} />}
        trailing={
          finished && attempt.score != null ? (
            <Pill label={faPercent(attempt.score)} tone={scoreTone(attempt.score)} />
          ) : undefined
        }
      />
    </View>
  );
}

function scoreTone(score: number) {
  if (score >= 0.8) return 'success' as const;
  if (score >= 0.5) return 'warning' as const;
  return 'danger' as const;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { gap: 14, padding: 18 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  list: { paddingVertical: 4 },
  rowPad: { paddingHorizontal: 14 },
});
