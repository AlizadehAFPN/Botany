import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { chapterLabel } from '@/catalog/labels';
import { readingMinutes } from '@/features/reader/readingTime';
import { t } from '@/i18n/fa';
import { faPercent } from '@/lib/format';
import { AppText, Button, Divider, elevation, Glyph, Icon, PressableScale, smooth, SunDial, useTheme } from '@/ui';

import type { Day } from '../hooks';
import { reviewMinutes, type StepState } from '../plan';
import { WeekLeaves } from './WeekLeaves';

const startReview = (mode: 'due' | 'all') => router.push({ pathname: '/review', params: { scope: 'all', mode } });
const openChapter = (chapterId: string) => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId } });

/**
 * «برگِ امروز», the day's sheet (a «برگ» is a leaf and a page): one card that says what today
 * asks for and what to do now. On top, how far off the exam is; then the step to take, with
 * the one button that takes it and a sun that fills as the day gets done; under it the day's
 * short list, each line open to a tap; and at the foot the week, a leaf a day.
 */
export function DayLeaf({ day, now }: { day: Day | undefined; now: number }) {
  const theme = useTheme();
  const { surface, border } = theme.colors;
  return (
    <View style={[styles.leaf, smooth, { backgroundColor: surface, borderColor: border }, elevation(theme, 'lg')]}>
      {day ? <Sheet day={day} now={now} /> : <View style={styles.placeholder} />}
    </View>
  );
}

function Sheet({ day, now }: { day: Day; now: number }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const { plan, reading } = day;
  const minutes = reading ? readingMinutes(reading.chapter.summary) : 0;
  const breakdown = [
    day.due > 0 ? t.today.waitingDue(day.due) : null,
    day.fresh > 0 ? t.today.newAvailable(day.fresh) : null,
    t.today.about(reviewMinutes(day.waiting)),
  ]
    .filter(Boolean)
    .join(t.common.sep);
  const chapterLine = reading
    ? [catalog.course(reading.chapter.courseId)?.title, chapterLabel(reading.chapter), minutes > 0 ? t.chapter.readingTime(minutes) : null]
        .filter(Boolean)
        .join(t.common.sep)
    : '';

  const now_ =
    plan.current === 'review'
      ? {
          title: t.today.reviewNow(day.waiting),
          detail: breakdown,
          action: <Button label={day.reviewed > 0 ? t.today.continueReview : t.today.startReview} icon="play" size="lg" onPress={() => startReview('due')} fullWidth />,
        }
      : plan.current === 'read' && reading
        ? {
            title: reading.chapter.title,
            detail: chapterLine,
            action: <Button label={t.today.openChapter} icon="book" size="lg" onPress={() => openChapter(reading.chapter.id)} fullWidth />,
          }
        : null;

  const doneLines = [
    day.reviewed > 0 ? t.today.doneReviewed(day.reviewed) : null,
    day.readToday > 0 ? t.today.doneRead(day.readToday) : null,
    t.today.doneTomorrow,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <View style={styles.head}>
        <View style={styles.mark}>
          <View style={[styles.markLeaf, { backgroundColor: theme.colors.primary }]} />
          <AppText variant="label" weight="bold" color="primary">
            {t.today.leaf}
          </AppText>
        </View>
        <ExamChip day={day} />
      </View>

      <View style={styles.now}>
        <SunDial value={plan.finished ? 1 : plan.progress} size={104} color={theme.colors.accentBright} trackColor={theme.colors.border} rays={36} weight={3}>
          {plan.finished ? (
            <Glyph name="check-bold" size={34} color="primary" />
          ) : plan.progress > 0 ? (
            <AppText variant="title" weight="extrabold" color="primary">
              {faPercent(plan.progress)}
            </AppText>
          ) : (
            <Glyph name={plan.total === 0 ? 'seed-outline' : 'sprout'} size={34} color="primary" />
          )}
        </SunDial>
        <View style={styles.flex}>
          {now_ ? (
            <>
              <AppText variant="caption" weight="bold" color="accent">
                {plan.total > 1 ? t.today.step(plan.position, plan.total) : plan.current === 'read' ? t.today.reading[reading?.kind ?? 'next'] : t.today.reviewTitle}
              </AppText>
              <AppText variant="headline" weight="extrabold" numberOfLines={2} bidi accessibilityRole="header">
                {now_.title}
              </AppText>
              <AppText variant="caption" color="textMuted">
                {now_.detail}
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="headline" weight="extrabold" accessibilityRole="header">
                {plan.finished ? t.today.doneTitle : day.hasCards ? t.today.caughtUpTitle : t.today.noCardsYet}
              </AppText>
              <AppText variant="label" color="textMuted">
                {plan.finished ? doneLines : day.hasCards ? t.today.nothingToday : t.today.plan.reviewIdleHint}
              </AppText>
            </>
          )}
        </View>
      </View>

      {now_ ? now_.action : day.hasCards ? <Button label={t.today.freePractice} icon="shuffle" variant="tonal" size="lg" onPress={() => startReview('all')} fullWidth /> : null}

      <Divider />
      <View style={styles.steps}>
        {plan.steps.map((step) =>
          step.kind === 'review' ? (
            <StepRow
              key="review"
              state={step.state}
              title={t.today.plan.review}
              detail={
                step.state === 'idle'
                  ? t.today.plan.reviewIdle
                  : day.waiting > 0
                    ? [t.today.plan.reviewLeft(day.waiting), day.reviewed > 0 ? t.today.plan.reviewDone(day.reviewed) : null].filter(Boolean).join(t.common.sep)
                    : t.today.plan.reviewDone(day.reviewed)
              }
              onPress={day.waiting > 0 ? () => startReview('due') : undefined}
            />
          ) : step.state === 'idle' ? null : (
            <StepRow
              key="read"
              state={step.state}
              title={step.state === 'extra' ? `${t.today.plan.readDone(day.readToday)}${t.common.sep}${t.today.plan.extra}` : t.today.plan.read}
              detail={reading ? reading.chapter.title : t.today.plan.readDone(day.readToday)}
              onPress={reading ? () => openChapter(reading.chapter.id) : undefined}
            />
          ),
        )}
      </View>

      <Divider />
      <WeekLeaves now={now} />
    </>
  );
}

/** How far off the nearest exam is; a tap opens the exam dates. Without a date, the way to set one. */
function ExamChip({ day }: { day: Day }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const exam = day.exam;
  const course = exam ? catalog.course(exam.courseId) : undefined;
  const label = exam ? (catalog.courses.length > 1 && course ? t.today.examOf(exam.days, course.title) : t.today.examIn(exam.days)) : t.today.setExamDate;
  return (
    <PressableScale
      onPress={() => router.push('/exam-dates')}
      pressedScale={0.96}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.exam, exam ? { backgroundColor: theme.colors.accentSoft } : { borderWidth: 1, borderColor: theme.colors.border }]}>
      <Icon name={exam ? 'hourglass-outline' : 'calendar-outline'} size={13} color={exam ? 'accent' : 'textMuted'} />
      <AppText variant="caption" weight="bold" color={exam ? 'accent' : 'textMuted'} numberOfLines={1} style={styles.examText}>
        {label}
      </AppText>
    </PressableScale>
  );
}

interface StepRowProps {
  state: StepState;
  title: string;
  detail: string;
  onPress?: () => void;
}

/** One line of the day's list: its mark (done, now, later), what it is, and where it stands. */
function StepRow({ state, title, detail, onPress }: StepRowProps) {
  const theme = useTheme();
  const { primary, primarySoft, border, onPrimary } = theme.colors;
  const done = state === 'done' || state === 'extra';
  const mark: ReactNode = done ? (
    <View style={[styles.stepMark, { backgroundColor: primary }]}>
      <Glyph name="check-bold" size={13} tint={onPrimary} />
    </View>
  ) : state === 'now' ? (
    <View style={[styles.stepMark, { backgroundColor: primarySoft, borderWidth: 2, borderColor: primary }]}>
      <View style={[styles.stepDot, { backgroundColor: primary }]} />
    </View>
  ) : (
    <View style={[styles.stepMark, { borderWidth: 2, borderColor: border }, state === 'idle' && styles.stepIdle]} />
  );
  const row = (
    <View style={styles.step}>
      {mark}
      <View style={styles.flex}>
        <AppText variant="label" weight={state === 'now' ? 'bold' : 'semibold'} color={state === 'idle' ? 'textMuted' : 'text'} numberOfLines={1}>
          {title}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={1} bidi>
          {detail}
        </AppText>
      </View>
      {onPress ? <Icon name="chevron-forward" size={16} color="textFaint" /> : null}
    </View>
  );
  if (!onPress) return row;
  return (
    <PressableScale onPress={onPress} pressedScale={0.985} accessibilityRole="button" accessibilityLabel={`${title}، ${detail}`}>
      {row}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // A sheet cut like a leaf: two full corners, two tight ones.
  leaf: {
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderTopStartRadius: 40,
    borderBottomEndRadius: 40,
    borderTopEndRadius: 16,
    borderBottomStartRadius: 16,
  },
  placeholder: { height: 380 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  markLeaf: { width: 11, height: 11, borderTopStartRadius: 9, borderBottomEndRadius: 9, borderTopEndRadius: 2, borderBottomStartRadius: 2 },
  exam: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999 },
  examText: { flexShrink: 1 },
  now: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  steps: { gap: 14 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepMark: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepDot: { width: 8, height: 8, borderRadius: 4 },
  stepIdle: { borderStyle: 'dashed' },
});
