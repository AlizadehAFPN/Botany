import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { useAttempts, useDeleteAttempt } from '@/features/quiz/hooks';
import type { AttemptSummary } from '@/features/quiz/types';
import { TabActions } from '@/features/shell/TabActions';
import { t } from '@/i18n/fa';
import { outOf20 } from '@/features/quiz/grading';
import { faDate } from '@/lib/format';
import {
  AppText,
  Button,
  Columns,
  Divider,
  EmptyState,
  HeroCard,
  HeroChip,
  Icon,
  IconTile,
  ListRow,
  Pill,
  Screen,
  SectionHeader,
  Surface,
  useLayout,
} from '@/ui';

export default function ExamsScreen() {
  const catalog = useCatalog();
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
    <Screen tab width={layout.size === 'expanded' ? 'wide' : 'reading'} title={t.exams.title} accessory={<TabActions />}>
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
                <AttemptList attempts={open} onDelete={confirmDelete} />
              </>
            ) : null}
          </>
        }>
        <SectionHeader title={t.exams.history} />
        {finished.length > 0 ? (
          <AttemptList attempts={finished} onDelete={confirmDelete} />
        ) : (
          <EmptyState glyph="clipboard-text-outline" title={t.exams.noHistory} tone="neutral" fill />
        )}
      </Columns>
    </Screen>
  );
}

function AttemptList({ attempts, onDelete }: { attempts: AttemptSummary[]; onDelete: (attempt: AttemptSummary) => void }) {
  return (
    <Surface padding={0} style={styles.list}>
      {attempts.map((attempt, i) => (
        <View key={attempt.id}>
          {i > 0 ? <Divider /> : null}
          <AttemptRow attempt={attempt} onDelete={() => onDelete(attempt)} />
        </View>
      ))}
    </Surface>
  );
}

/**
 * One exam: the row opens it (to go on with it, or to its result), and the bin at its end
 * removes it. Nothing is hidden behind a long press, though a long press still works.
 */
function AttemptRow({ attempt, onDelete }: { attempt: AttemptSummary; onDelete: () => void }) {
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
        chevron={false}
        onPress={open}
        onLongPress={onDelete}
        leading={<IconTile icon={finished ? 'document-text' : 'hourglass'} tone={finished ? 'primary' : 'warning'} />}
        trailing={
          <View style={styles.trailing}>
            {!finished ? (
              <AppText variant="label" weight="bold" color="primary">
                {t.today.resume}
              </AppText>
            ) : attempt.score != null ? (
              <Pill label={t.exam.outOf20(outOf20(attempt.score))} tone={scoreTone(attempt.score)} />
            ) : null}
            <Pressable
              onPress={onDelete}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t.exams.deleteLabel(attempt.title)}
              style={({ pressed }) => [styles.bin, { opacity: pressed ? 0.5 : 1 }]}>
              <Icon name="trash-outline" size={19} color="textFaint" />
            </Pressable>
          </View>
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
  rowPad: { paddingStart: 14, paddingEnd: 6 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bin: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
