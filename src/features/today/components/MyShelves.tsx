import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import type { Course } from '@/catalog/types';
import { useCardCounts, useExamStarts, useGrowth, useNewCardsToday } from '@/features/flashcards/hooks';
import { coverSize } from '@/features/library/bookArt';
import { BookCover } from '@/features/library/components/BookCover';
import { courseGlyph } from '@/features/library/courseArt';
import { shelfOf } from '@/features/library/shelf';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { calendarDaysBetween, faDigits, faPercent } from '@/lib/format';
import { mix } from '@/ui/color';
import { AppText, Icon, ProgressBar, SectionHeader, Surface, useTheme } from '@/ui';

import { byExam } from '../plan';

/** Covers shown on a course's little shelf, and how wide an ordinary one stands. */
const MAX_COVERS = 3;
const COVER_UNIT = 30;

/**
 * «قفسهٔ من»: every course as a small shelf of its volumes, the one whose exam comes first on
 * top. Each says how far off its exam is, how much of it is read and learned, and what waits
 * in it today; a tap opens the course's shelf.
 */
export function MyShelves({ now }: { now: number }) {
  const catalog = useCatalog();
  const examStarts = useExamStarts();
  return (
    <>
      <SectionHeader title={t.today.shelves} />
      {byExam(catalog.courses, examStarts, now).map((course) => (
        <CourseShelf key={course.id} course={course} examStart={examStarts.get(course.id)} now={now} />
      ))}
    </>
  );
}

function CourseShelf({ course, examStart, now }: { course: Course; examStart: number | undefined; now: number }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const counts = useCardCounts(course.chapterIds, now);
  const fresh = useNewCardsToday(course.chapterIds, now) ?? 0;
  const growth = useGrowth(course.chapterIds);
  const progress = useChapterProgress();
  const waiting = (counts?.due ?? 0) + fresh;
  const toRead = chaptersToRead(course.chapterIds);
  const read = toRead.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  const daysLeft = examStart !== undefined ? calendarDaysBetween(now, examStart) : null;
  const volumes = shelfOf(catalog, course.id).slice(0, MAX_COVERS);
  const glyph = courseGlyph(course);
  const { clay, shadow, accentBright } = theme.colors;
  const facts = [
    toRead.length > 0 ? t.shelf.read(read, toRead.length) : null,
    growth && growth.total > 0 ? t.today.learned(faPercent(growth.grown / growth.total)) : null,
  ]
    .filter(Boolean)
    .join(t.common.sep);

  return (
    <Surface
      padding={14}
      onPress={() => router.push({ pathname: '/course/[courseId]', params: { courseId: course.id } })}
      accessibilityLabel={`${course.title}، ${facts}`}>
      <View style={styles.row}>
        {/* The course's volumes, standing on their board. */}
        <View>
          <View style={styles.covers}>
            {volumes.map((volume) => {
              const size = coverSize(volume.kind, COVER_UNIT);
              return <BookCover key={volume.id} book={volume} glyph={glyph} width={size.width} height={size.height} mini />;
            })}
          </View>
          <View style={[styles.board, { backgroundColor: mix(clay, shadow, theme.dark ? 0.62 : 0.34) }]} />
        </View>
        <View style={styles.flex}>
          <AppText weight="bold" numberOfLines={1} bidi>
            {course.title}
          </AppText>
          <AppText variant="caption" weight={daysLeft !== null && daysLeft >= 0 ? 'semibold' : 'regular'} color={daysLeft !== null && daysLeft >= 0 ? 'accent' : 'textMuted'}>
            {daysLeft !== null && daysLeft >= 0 ? t.today.examIn(daysLeft) : t.today.noExamDate}
          </AppText>
          <View style={styles.meter}>
            <ProgressBar value={toRead.length ? read / toRead.length : 0} height={5} />
          </View>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {facts}
          </AppText>
        </View>
        {waiting > 0 ? (
          <View style={[styles.tag, { backgroundColor: accentBright }]}>
            <AppText variant="label" weight="extrabold" style={styles.tagText}>
              {faDigits(waiting)}
            </AppText>
            <AppText variant="caption" weight="semibold" style={styles.tagText}>
              {t.library.stats.cards}
            </AppText>
          </View>
        ) : (
          <Icon name="chevron-forward" size={17} color="textFaint" />
        )}
      </View>
    </Surface>
  );
}

/** Dark ink for text on the gold tag (as on a course card's due tag). */
const TAG_INK = '#2B2006';

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  covers: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingHorizontal: 4 },
  board: { height: 4, borderRadius: 2 },
  meter: { marginTop: 6, marginBottom: 3 },
  tag: { alignItems: 'center', minWidth: 46, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 14 },
  tagText: { color: TAG_INK },
});
