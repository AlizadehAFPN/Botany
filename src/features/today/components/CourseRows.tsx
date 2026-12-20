import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { encodeScope } from '@/catalog/scope';
import type { Course } from '@/catalog/types';
import { useCardCounts, useNewCardsToday } from '@/features/flashcards/hooks';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { t } from '@/i18n/fa';
import { AppText, Divider, Icon, PressableScale, SectionHeader, Surface, useTheme } from '@/ui';

/** Every course with what waits in it today; the round button starts that course's review. */
export function CourseRows({ now }: { now: number }) {
  const catalog = useCatalog();
  return (
    <>
      <SectionHeader title={t.today.courses} />
      <Surface padding={0} style={styles.list}>
        {catalog.courses.map((course, i) => (
          <View key={course.id}>
            {i > 0 ? (
              <View style={styles.divider}>
                <Divider />
              </View>
            ) : null}
            <CourseRow course={course} now={now} />
          </View>
        ))}
      </Surface>
    </>
  );
}

function CourseRow({ course, now }: { course: Course; now: number }) {
  const theme = useTheme();
  const counts = useCardCounts(course.chapterIds, now);
  const fresh = useNewCardsToday(course.chapterIds, now) ?? 0;
  const due = counts?.due ?? 0;
  const waiting = due + fresh;
  const status = !counts
    ? ' '
    : counts.total === 0
      ? t.common.chapters(course.chapterIds.length)
      : waiting === 0
        ? t.today.upToDate
        : [due > 0 ? t.library.due(due) : null, fresh > 0 ? t.today.newAvailable(fresh) : null].filter(Boolean).join(t.common.sep);

  return (
    <View style={styles.row}>
      <PressableScale
        onPress={() => router.push({ pathname: '/course/[courseId]', params: { courseId: course.id } })}
        pressedScale={0.985}
        accessibilityRole="button"
        accessibilityLabel={course.title}
        style={styles.main}>
        <CourseEmblem course={course} size={46} />
        <View style={styles.flex}>
          <AppText weight="semibold" numberOfLines={1} bidi>
            {course.title}
          </AppText>
          <AppText variant="caption" color={waiting > 0 ? 'accent' : 'textMuted'} weight={waiting > 0 ? 'semibold' : 'regular'}>
            {status}
          </AppText>
        </View>
      </PressableScale>
      {waiting > 0 ? (
        <PressableScale
          onPress={() =>
            router.push({ pathname: '/review', params: { scope: encodeScope({ type: 'course', id: course.id }), mode: 'due' } })
          }
          pressedScale={0.9}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${t.today.startReview}: ${course.title}`}
          style={[styles.play, { backgroundColor: theme.colors.primarySoft }]}>
          <Icon name="play" size={17} color="primary" />
        </PressableScale>
      ) : (
        <Icon name="chevron-forward" size={17} color="textFaint" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingVertical: 4 },
  divider: { marginStart: 74 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
