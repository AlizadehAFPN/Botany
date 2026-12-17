import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { useAttempts, useDeleteAttempt } from '@/features/quiz/hooks';
import type { AttemptSummary } from '@/features/quiz/types';
import { t } from '@/i18n/fa';
import { faDate, faPercent } from '@/lib/format';
import {
  AppText,
  Button,
  Columns,
  Divider,
  EmptyState,
  HeroCard,
  HeroChip,
  IconTile,
  ListRow,
  Pill,
  Screen,
  SectionHeader,
  Surface,
  useLayout,
} from '@/ui';

export default function ExamsScreen() {
  const attempts = useAttempts();
  const deleteAttempt = useDeleteAttempt();
  const layout = useLayout();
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
    // On a wide window what there is to do sits beside what has been done.
    <Screen tab width={layout.size === 'expanded' ? 'wide' : 'reading'} title={t.exams.title}>
      <Columns
        lead={
          <>
            <HeroCard pattern="plots" seed={1} style={styles.hero}>
              <HeroChip label={t.common.questions(catalog.totals.cards + catalog.totals.questions)} glyph="clipboard-check-outline" />
              <View>
                <AppText variant="headline" weight="extrabold" color="onHero">
                  {t.exams.newExam}
                </AppText>
                <AppText variant="label" color="onHeroMuted">
                  {t.exams.newExamHint}
                </AppText>
              </View>
              <Button label={t.builder.title} icon="add" size="lg" variant="onHero" disabled={!hasContent} onPress={() => router.push('/exam/new')} />
            </HeroCard>

            {open.length > 0 ? (
              <>
                <SectionHeader title={t.exams.inProgress} />
                <AttemptList attempts={open} onLongPress={confirmDelete} />
              </>
            ) : null}
          </>
        }>
        <SectionHeader title={t.exams.history} />
        {finished.length > 0 ? (
          <AttemptList attempts={finished} onLongPress={confirmDelete} note={t.exams.deleteHint} />
        ) : (
          <EmptyState glyph="clipboard-text-outline" title={t.exams.noHistory} tone="neutral" fill />
        )}
      </Columns>
    </Screen>
  );
}

function AttemptList({
  attempts,
  onLongPress,
  note,
}: {
  attempts: AttemptSummary[];
  onLongPress: (attempt: AttemptSummary) => void;
  /** A quiet line that closes the list, on the same paper: on the photograph it would be lost among the leaves. */
  note?: string;
}) {
  return (
    <Surface padding={0} style={styles.list}>
      {attempts.map((attempt, i) => (
        <View key={attempt.id}>
          {i > 0 ? <Divider /> : null}
          <AttemptRow attempt={attempt} onLongPress={() => onLongPress(attempt)} />
        </View>
      ))}
      {note ? (
        <>
          <Divider />
          <AppText variant="caption" color="textFaint" align="center" style={styles.note}>
            {note}
          </AppText>
        </>
      ) : null}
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
        leading={<IconTile icon={finished ? 'document-text' : 'hourglass'} tone={finished ? 'primary' : 'warning'} />}
        trailing={
          finished && attempt.score != null ? (
            // A pill keeps to the top of its row; the box centres it on the row's two lines.
            <View>
              <Pill label={faPercent(attempt.score)} tone={scoreTone(attempt.score)} />
            </View>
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
  hero: { gap: 16 },
  list: { paddingVertical: 4 },
  rowPad: { paddingHorizontal: 14 },
  note: { paddingHorizontal: 14, paddingVertical: 10 },
});
