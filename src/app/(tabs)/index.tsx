import { router } from 'expo-router';

import { useCatalog } from '@/catalog/store';
import { useNow } from '@/db/queries';
import { useAttempts } from '@/features/quiz/hooks';
import { NextReadingCard } from '@/features/reader/components/NextReadingCard';
import { TabActions } from '@/features/shell/TabActions';
import { CourseRows } from '@/features/today/components/CourseRows';
import { ReviewHero } from '@/features/today/components/ReviewHero';
import { WeekStrip } from '@/features/today/components/WeekStrip';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDate, faWeekday } from '@/lib/format';
import { AppText, Columns, EmptyState, IconTile, ListRow, Screen, SectionHeader, Surface, useLayout } from '@/ui';

/**
 * Today answers one question: what do I do now? The day's review first, then the chapter to
 * read next, an exam left open, and what waits in each course. Looking back (statistics, the
 * study field) is the progress tab's job; this screen only keeps the week in one line.
 */
export default function TodayScreen() {
  const catalog = useCatalog();
  const now = useNow();
  const layout = useLayout();
  const overline = `${faWeekday(now)}${t.common.sep}${faDate(now)}`;
  const wide = layout.size === 'expanded';

  if (catalog.totals.chapters === 0) {
    return (
      <Screen tab width={wide ? 'wide' : 'reading'} title={t.today.title} overline={overline} accessory={<TabActions />}>
        <EmptyState
          glyph="sprout"
          title={t.today.noContent}
          message={t.today.noContentMessage}
          actionLabel={t.today.chooseCourses}
          onAction={() => router.push('/courses')}
        />
      </Screen>
    );
  }

  return (
    <Screen tab width={wide ? 'wide' : 'reading'} title={t.today.title} overline={overline} accessory={<TabActions />}>
      {/* On a wide window the day's work sits beside the courses and the week. */}
      <Columns
        lead={
          <>
            <ReviewHero now={now} />
            <NextReadingCard />
            {features.exams ? <UnfinishedExam /> : null}
          </>
        }>
        {/* Beside the review card, the second column opens with a card too, not with a heading. */}
        {wide ? <WeekStrip now={now} /> : null}
        <CourseRows now={now} />
        {wide ? null : <WeekStrip now={now} />}
      </Columns>
    </Screen>
  );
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
