import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { encodeScope } from '@/catalog/scope';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { HeaderAskButton } from '@/features/ask/components/AskButton';
import { useAskFocus } from '@/features/ask/focus';
import { useExamStarts } from '@/features/flashcards/hooks';
import { useBookOpening } from '@/features/library/components/BookOpening';
import { Bookshelf } from '@/features/library/components/Bookshelf';
import { GrowthCard } from '@/features/library/components/GrowthCard';
import { StudyActions } from '@/features/library/components/StudyActions';
import { courseArt } from '@/features/library/courseArt';
import { shelfOf } from '@/features/library/shelf';
import { t } from '@/i18n/fa';
import { calendarDaysBetween } from '@/lib/format';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, Columns, EmptyState, Icon, PressableScale, scaled, Screen, SectionHeader, Surface, useLayout, useTheme } from '@/ui';

/**
 * A course is a shelf: the volumes it is studied from stand on it (the professor's notes, the
 * books, the glossary; a course that is not split into books is one volume). A tap opens a
 * volume into its own page, with its chapters and its own review, and coming back closes it
 * (BookOpening). Under the shelf, what covers the whole course: every volume's cards together.
 */
export default function CourseScreen() {
  const catalog = useCatalog();
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const course = catalog.course(courseId);
  const now = useNow();
  const theme = useTheme();
  const layout = useLayout();
  const opening = useBookOpening();
  useAskFocus(course ? { kind: 'course', courseId: course.id } : null);

  if (!course) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
      </Screen>
    );
  }

  const volumes = shelfOf(catalog, course.id);
  const art = courseArt(course);
  const tint = theme.dark ? art.onDark : art.onLight;
  const wide = layout.size === 'expanded';
  // While a book is off the shelf its page covers the window: the bar's buttons would float on it.
  const away = opening.awayId !== null;

  // With one volume, the volume is the course: its own page has these same actions.
  const together =
    volumes.length > 1 ? (
      <View style={styles.section}>
        <SectionHeader title={t.shelf.together} />
        <StudyActions
          chapterIds={course.chapterIds}
          scope={encodeScope({ type: 'course', id: course.id })}
          now={now}
          examLabel={t.library.examCourse}
        />
      </View>
    ) : null;
  const about =
    course.description.length > 0 ? (
      <View style={styles.section}>
        <SectionHeader title={t.library.about} />
        <Surface>
          <RichContent blocks={course.description} compact />
        </Surface>
      </View>
    ) : null;

  return (
    <View style={styles.flex}>
      <Screen bottomInset width={wide ? 'wide' : 'reading'}>
        <Stack.Screen options={{ title: '', headerBackVisible: !away, headerLeft: () => (away ? null : <HeaderAskButton />) }} />
        <Header course={course} volumes={volumes.length} now={now} />
        <Bookshelf course={course} volumes={volumes} now={now} opening={opening} />
        <Columns
          lead={
            <>
              {together}
              {wide ? about : null}
            </>
          }>
          <GrowthCard chapterIds={course.chapterIds} now={now} tint={tint} />
          {wide ? null : about}
        </Columns>
      </Screen>
      {opening.overlay}
    </View>
  );
}

/** The course's name over its shelf, what stands on it, and how far off its exam is. */
function Header({ course, volumes, now }: { course: Course; volumes: number; now: number }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const layout = useLayout();
  const examStart = useExamStarts().get(course.id);
  const daysLeft = examStart !== undefined ? calendarDaysBetween(now, examStart) : null;
  const cards = catalog.cardsIn(course.chapterIds).length;
  const meta = [volumes > 1 ? t.shelf.sources(volumes) : null, t.common.chapters(course.chapterIds.length), cards > 0 ? t.common.cards(cards) : null]
    .filter(Boolean)
    .join(t.common.sep);
  return (
    <View style={styles.header}>
      <AppText
        variant="display"
        weight="extrabold"
        adaptive
        bidi
        accessibilityRole="header"
        style={{ fontSize: scaled(layout, 29), lineHeight: scaled(layout, 46) }}>
        {course.title}
      </AppText>
      {course.subtitle ? (
        <AppText color="textMuted" adaptive bidi>
          {course.subtitle}
        </AppText>
      ) : null}
      <View style={styles.meta}>
        <AppText variant="label" weight="medium" color="textMuted" adaptive>
          {meta}
        </AppText>
        {daysLeft !== null && daysLeft >= 0 ? (
          <PressableScale
            onPress={() => router.push('/exam-dates')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t.today.examIn(daysLeft)}
            style={[styles.exam, { backgroundColor: theme.colors.accentBright }]}>
            <Icon name="hourglass-outline" size={13} tint={EXAM_INK} />
            <AppText variant="caption" weight="bold" style={styles.examText}>
              {t.today.examIn(daysLeft)}
            </AppText>
          </PressableScale>
        ) : null}
      </View>
      {volumes > 1 ? (
        <AppText variant="caption" color="textMuted" adaptive>
          {t.shelf.hint}
        </AppText>
      ) : null}
    </View>
  );
}

/** Dark ink for text on the gold tag (as on a course card's due tag). */
const EXAM_INK = '#2B2006';

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 4 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 2 },
  exam: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999 },
  examText: { color: EXAM_INK },
  section: { gap: 10 },
});
