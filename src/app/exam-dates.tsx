/**
 * Exam dates, one per course, picked by Persian month and day (the year is the next one in
 * which that day is still ahead). Reviews of a course are kept before its exam
 * (features/flashcards/deadline.ts). Reached from the study section of settings.
 */
import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { Course } from '@/catalog/types';
import { useCatalog } from '@/catalog/store';
import { useNow } from '@/db/queries';
import { examStartOf, finalReviewDays } from '@/features/flashcards/deadline';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { t } from '@/i18n/fa';
import { calendarDaysBetween, dayKey, faDigits, localDayAt } from '@/lib/format';
import { dayKeyOfJalali, JALALI_MONTHS, jalaliMonthLength, jalaliOfDayKey } from '@/lib/jalali';
import { useSettings } from '@/settings/store';
import { AppText, Button, Divider, IconTile, Screen, Stepper, Surface } from '@/ui';

/** A course without a date gets this many days ahead when one is added, to adjust from. */
const NEW_DATE_DAYS_AHEAD = 30;

export default function ExamDatesScreen() {
  const catalog = useCatalog();
  return (
    <Screen bottomInset width="reading">
      <Stack.Screen options={{ title: t.examDates.title }} />
      <Surface>
        <View style={styles.head}>
          <IconTile icon="calendar-outline" tone="accent" size={38} />
          <AppText variant="label" color="textMuted" style={styles.flex}>
            {t.examDates.intro}
          </AppText>
        </View>
      </Surface>
      {catalog.courses.map((course) => (
        <CourseExamDate key={course.id} course={course} />
      ))}
    </Screen>
  );
}

function CourseExamDate({ course }: { course: Course }) {
  const now = useNow();
  const date = useSettings((s) => s.examDates[course.id]);
  const update = useSettings((s) => s.update);
  const start = examStartOf(date);

  const setDate = (next: string | null) => {
    const { [course.id]: _old, ...rest } = useSettings.getState().examDates;
    update({ examDates: next ? { ...rest, [course.id]: next } : rest });
  };

  /** The next day ahead (today counts) with this Persian month and day. */
  const pick = (jm: number, jd: number) => {
    const today = dayKey(now);
    const { jy } = jalaliOfDayKey(today);
    for (const year of [jy, jy + 1]) {
      const key = dayKeyOfJalali({ jy: year, jm, jd: Math.min(jd, jalaliMonthLength(year, jm)) });
      if (key >= today) return setDate(key);
    }
  };

  const j = start !== null && date ? jalaliOfDayKey(date) : null;
  const daysLeft = start !== null ? calendarDaysBetween(now, start) : null;
  const review = start !== null && now < start ? finalReviewDays(start) : null;

  return (
    <Surface style={styles.card}>
      <View style={styles.head}>
        <CourseEmblem course={course} size={42} />
        <View style={styles.flex}>
          <AppText weight="bold" bidi numberOfLines={2}>
            {course.title}
          </AppText>
          <AppText variant="caption" color={daysLeft !== null && daysLeft < 0 ? 'textMuted' : 'primary'} weight="semibold">
            {start !== null && j && daysLeft !== null
              ? t.examDates.summary(`${faDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]} ${faDigits(j.jy)}`, daysLeft)
              : t.examDates.none}
          </AppText>
        </View>
      </View>

      {j ? (
        <>
          <Divider />
          <View style={styles.row}>
            <AppText weight="medium" style={styles.flex}>
              {t.examDates.month}
            </AppText>
            <Stepper value={j.jm} min={1} max={12} onChange={(jm) => pick(jm, j.jd)} format={(m) => JALALI_MONTHS[m - 1]} />
          </View>
          <View style={styles.row}>
            <AppText weight="medium" style={styles.flex}>
              {t.examDates.day}
            </AppText>
            <Stepper value={j.jd} min={1} max={jalaliMonthLength(j.jy, j.jm)} onChange={(jd) => pick(j.jm, jd)} />
          </View>
          {review ? (
            <AppText variant="caption" color="textMuted">
              {t.examDates.finalReview(shortDate(review[0]), shortDate(review[review.length - 1]))}
            </AppText>
          ) : null}
          <Button label={t.examDates.remove} icon="trash-outline" variant="ghost" size="sm" onPress={() => setDate(null)} />
        </>
      ) : (
        <Button
          label={t.examDates.add}
          icon="calendar-outline"
          variant="tonal"
          onPress={() => setDate(dayKey(localDayAt(now, NEW_DATE_DAYS_AHEAD)))}
          fullWidth
        />
      )}
    </Surface>
  );
}

/** A day as '23 دی'. */
function shortDate(ts: number): string {
  const j = jalaliOfDayKey(dayKey(ts));
  return `${faDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]}`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
