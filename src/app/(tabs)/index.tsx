import { router } from 'expo-router';

import { useCatalog } from '@/catalog/store';
import { useNow } from '@/db/queries';
import { useAttempts } from '@/features/quiz/hooks';
import { TabActions } from '@/features/shell/TabActions';
import { DayLeaf } from '@/features/today/components/DayLeaf';
import { MyShelves } from '@/features/today/components/MyShelves';
import { useDay } from '@/features/today/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDate, faWeekday } from '@/lib/format';
import { AppText, Columns, EmptyState, IconTile, ListRow, Screen, SectionHeader, Surface, useLayout } from '@/ui';

/**
 * Today answers one question: what do I do now? The day's sheet («برگِ امروز», DayLeaf) holds
 * the whole answer: the step to take with its one button, the day's short list, the exam's
 * countdown and the week. Under it (beside it on a wide window) an exam left open, and the
 * courses as shelves. Looking back is the progress tab's job.
 */
export default function TodayScreen() {
  const catalog = useCatalog();
  const now = useNow();
  const layout = useLayout();
  const day = useDay(now);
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
      <Columns
        lead={
          <>
            <DayLeaf day={day} now={now} />
            {features.exams ? <UnfinishedExam /> : null}
          </>
        }>
        <MyShelves now={now} />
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
