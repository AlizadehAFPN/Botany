import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { useNow } from '@/db/queries';
import { useGrowth, useTodayReviewStats } from '@/features/flashcards/hooks';
import { useAttempts } from '@/features/quiz/hooks';
import { useExamAverage, useStreak } from '@/features/stats/hooks';
import { ContinueReading } from '@/features/today/components/ContinueReading';
import { CourseRows } from '@/features/today/components/CourseRows';
import { ReviewHero } from '@/features/today/components/ReviewHero';
import { StudyFieldCard } from '@/features/today/components/StudyFieldCard';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDate, faDigits, faPercent, faWeekday } from '@/lib/format';
import {
  AppText,
  Columns,
  columnWidth,
  elevation,
  EmptyState,
  Icon,
  IconTile,
  ListRow,
  Screen,
  SectionHeader,
  StatTile,
  Surface,
  useLayout,
  useTheme,
} from '@/ui';

export default function TodayScreen() {
  const now = useNow();
  const layout = useLayout();
  const overline = `${faWeekday(now)}${t.common.sep}${faDate(now)}`;

  if (catalog.totals.chapters === 0) {
    return (
      <Screen tab width={layout.size === 'expanded' ? 'wide' : 'reading'} title={t.today.title} overline={overline}>
        <EmptyState glyph="sprout" title={t.today.noContent} message={t.today.noContentMessage} />
      </Screen>
    );
  }

  // On a wide window the day's work sits beside the field and the courses; the field card is then half as wide.
  const wide = layout.size === 'expanded';
  const field = (
    <StudyFieldCard now={now} width={wide ? (columnWidth(layout, 'wide') - layout.gutter) / 2 : columnWidth(layout, 'reading')} />
  );

  return (
    <Screen tab width={wide ? 'wide' : 'reading'} title={t.today.title} overline={overline} accessory={<Streak now={now} />}>
      <Columns
        lead={
          <>
            <ReviewHero now={now} />
            <Stats now={now} />
            {features.exams ? <UnfinishedExam /> : null}
            <ContinueReading />
          </>
        }>
        {/* Beside the review card, the second column opens with a card too, not with a heading. */}
        {wide ? field : null}
        <CourseRows now={now} />
        {wide ? null : field}
      </Columns>
    </Screen>
  );
}

/** Days studied in a row, beside the title. */
function Streak({ now }: { now: number }) {
  const theme = useTheme();
  const streak = useStreak(now);
  if (!streak) return null;
  return (
    <View
      accessible
      accessibilityLabel={t.today.streakDays(streak)}
      style={[styles.streak, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }, elevation(theme, 'sm')]}>
      <Icon name="flame" size={17} tint={theme.colors.accentBright} />
      <AppText variant="label" weight="extrabold">
        {faDigits(streak)}
      </AppText>
      <AppText variant="caption" color="textMuted">
        {t.today.streak}
      </AppText>
    </View>
  );
}

function Stats({ now }: { now: number }) {
  const today = useTodayReviewStats(now);
  const growth = useGrowth(catalog.allChapterIds());
  const reviews = today.data?.reviews ?? 0;
  return (
    <View style={styles.stats}>
      <StatTile glyph="cards" label={t.today.reviewedToday} value={faDigits(reviews)} tone="primary" />
      <StatTile
        glyph="bullseye-arrow"
        label={t.today.accuracy}
        value={reviews > 0 ? faPercent((today.data?.remembered ?? 0) / reviews) : '—'}
        tone="accent"
      />
      {features.exams ? <ExamAverage /> : <StatTile glyph="tree" label={t.today.learned} value={faDigits(growth?.grown ?? 0)} tone="success" />}
    </View>
  );
}

function ExamAverage() {
  const average = useExamAverage();
  return <StatTile icon="ribbon" label={t.today.examAverage} value={average.data != null ? faPercent(average.data) : '—'} tone="info" />;
}

function UnfinishedExam() {
  const attempts = useAttempts();
  const open = attempts.data?.find((a) => a.finishedAt === null);
  if (!open) return null;
  return (
    <>
      <SectionHeader title={t.today.unfinishedExam} />
      <Surface padding={14} onPress={() => router.push({ pathname: '/exam/[attemptId]', params: { attemptId: open.id } })}>
        <ListRow
          title={open.title}
          subtitle={t.exams.answered(open.answeredCount, open.total)}
          leading={<IconTile icon="document-text" tone="warning" />}
          trailing={
            <AppText variant="label" weight="bold" color="primary">
              {t.today.resume}
            </AppText>
          }
          chevron
          bidi
        />
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 8,
  },
  stats: { flexDirection: 'row', gap: 10 },
});
