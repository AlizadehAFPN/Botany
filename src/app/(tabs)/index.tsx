import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import { useNow } from '@/db/queries';
import { useCardCounts, useNewCardsLeft, useTodayReviewStats } from '@/features/flashcards/hooks';
import { useAttempts } from '@/features/quiz/hooks';
import { useLastOpenedChapter } from '@/features/reader/hooks';
import { useExamAverage, useStreak } from '@/features/stats/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDate, faDigits, faPercent } from '@/lib/format';
import { AppText, Button, EmptyState, Icon, ListRow, Screen, SectionHeader, StatTile, Surface, useTheme } from '@/ui';

export default function TodayScreen() {
  const now = useNow();

  if (catalog.totals.chapters === 0) {
    return (
      <Screen tab title={t.today.title}>
        <EmptyState icon="library-outline" title={t.today.noContent} message={t.today.noContentMessage} />
      </Screen>
    );
  }

  return (
    <Screen tab title={t.today.title}>
      <AppText color="textMuted" style={styles.date}>
        {faDate(now)}
      </AppText>
      <ReviewCard now={now} />
      <Stats now={now} />
      {features.exams ? <UnfinishedExam /> : null}
      <ContinueReading />
    </Screen>
  );
}

function ReviewCard({ now }: { now: number }) {
  const theme = useTheme();
  const counts = useCardCounts(catalog.allChapterIds(), now);
  const newLeft = useNewCardsLeft(now);
  if (!counts || newLeft === undefined) return <Surface style={styles.placeholder}>{null}</Surface>;

  const newToday = Math.min(newLeft, counts.new);
  const hasWork = counts.due + newToday > 0;

  return (
    <Surface tone="primarySoft" style={styles.review}>
      <View style={styles.reviewHeader}>
        <View style={[styles.reviewIcon, { backgroundColor: theme.colors.primary }]}>
          <Icon name="albums" size={22} tint={theme.colors.onPrimary} />
        </View>
        <AppText variant="title" weight="bold" style={styles.flex}>
          {t.today.reviewTitle}
        </AppText>
      </View>
      {hasWork ? (
        <>
          <View style={styles.reviewCounts}>
            {/* Lead with whatever there is: due reviews, or only new cards. */}
            <AppText variant="headline" weight="bold" color="primary">
              {counts.due > 0 ? t.today.dueNow(counts.due) : t.today.newAvailable(newToday)}
            </AppText>
            {counts.due > 0 && newToday > 0 ? (
              <AppText color="textMuted">{`+ ${t.today.newAvailable(newToday)}`}</AppText>
            ) : null}
          </View>
          <Button
            label={t.today.startReview}
            size="lg"
            icon="play"
            onPress={() => router.push({ pathname: '/review', params: { scope: 'all', mode: 'due' } })}
          />
        </>
      ) : (
        <AppText color="textMuted">{t.today.allCaughtUp}</AppText>
      )}
    </Surface>
  );
}

function Stats({ now }: { now: number }) {
  const today = useTodayReviewStats(now);
  const streak = useStreak(now);
  return (
    <View style={styles.stats}>
      <StatTile icon="layers" label={t.today.reviewedToday} value={faDigits(today.data?.reviews ?? 0)} color="accent" />
      <StatTile icon="flame" label={t.today.streak} value={faDigits(streak ?? 0)} color="warning" />
      {features.exams ? <ExamAverage /> : null}
    </View>
  );
}

function ExamAverage() {
  const average = useExamAverage();
  return (
    <StatTile
      icon="ribbon"
      label={t.today.examAverage}
      value={average.data != null ? faPercent(average.data) : '—'}
      color="info"
    />
  );
}

function UnfinishedExam() {
  const attempts = useAttempts();
  const open = attempts.data?.find((a) => a.finishedAt === null);
  if (!open) return null;
  return (
    <>
      <SectionHeader title={t.today.unfinishedExam} />
      <Surface onPress={() => router.push({ pathname: '/exam/[attemptId]', params: { attemptId: open.id } })}>
        <ListRow
          title={open.title}
          subtitle={t.exams.answered(open.answeredCount, open.total)}
          leading={<Icon name="document-text" color="warning" />}
          trailing={<AppText weight="bold" color="primary">{t.today.resume}</AppText>}
          chevron
          bidi
        />
      </Surface>
    </>
  );
}

function ContinueReading() {
  const chapterId = useLastOpenedChapter();
  const chapter = chapterId ? catalog.chapter(chapterId) : undefined;
  if (!chapter) return null;
  const course = catalog.course(chapter.courseId);
  return (
    <>
      <SectionHeader title={t.today.continueReading} />
      <Surface
        accent={course?.color}
        onPress={() => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId: chapter.id } })}>
        <ListRow
          title={chapter.title}
          subtitle={course ? `${course.title}${t.common.sep}${chapterLabel(chapter)}` : undefined}
          leading={<Icon name="book" color="primary" />}
          chevron
          bidi
        />
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  date: { marginTop: -12 },
  placeholder: { height: 160 },
  review: { gap: 14, padding: 18 },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  reviewCounts: { gap: 2 },
  stats: { flexDirection: 'row', gap: 10 },
});
