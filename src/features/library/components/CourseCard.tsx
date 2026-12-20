import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import type { Course } from '@/catalog/types';
import { useCardCounts } from '@/features/flashcards/hooks';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { AppText, elevation, Glyph, HeroChip, Icon, PressableScale, ProgressBar, smooth, useLayout, useTheme } from '@/ui';

import { courseArt } from '../courseArt';
import { CourseCover } from './CourseCover';

export interface CourseCardProps {
  course: Course;
  now: number;
  /** A tall cover for a grid of many courses, instead of the full-width card. */
  tile?: boolean;
}

function openCourse(courseId: string) {
  router.push({ pathname: '/course/[courseId]', params: { courseId } });
}

/** Cards waiting for review, as a gold tag on the cover. */
function DueTag({ count }: { count: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.due, { backgroundColor: theme.colors.accentBright }]}>
      <Icon name="time" size={13} tint={INK} />
      <AppText variant="caption" weight="bold" style={styles.dueText}>
        {t.library.due(count)}
      </AppText>
    </View>
  );
}

/**
 * A course in the library: its cover, how much of it has been read and what waits for review.
 * In a row of cards it fills its cell, so the cards of a row end on one line.
 */
export function CourseCard({ course, now, tile = false }: CourseCardProps) {
  const catalog = useCatalog();
  const theme = useTheme();
  const { roomy } = useLayout();
  const progress = useChapterProgress();
  const counts = useCardCounts(course.chapterIds, now);
  // Progress counts the chapters there are to read; the glossary is not one of them.
  const toRead = chaptersToRead(course.chapterIds);
  const total = toRead.length;
  const read = toRead.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  const due = counts?.due ?? 0;
  const art = courseArt(course);
  const shape = [styles.card, smooth, { borderRadius: theme.radius.xl, borderColor: theme.colors.border }, elevation(theme, 'md')];

  if (tile) {
    return (
      <PressableScale
        onPress={() => openCourse(course.id)}
        accessibilityRole="button"
        accessibilityLabel={course.title}
        style={[shape, styles.tile]}>
        <CourseCover course={course} watermark={roomy ? 120 : 104} style={[styles.tileCover, roomy && styles.tileCoverRoomy]}>
          <View style={styles.top}>
            <View style={styles.tileGlyph}>
              <Glyph name={art.glyph} size={22} color="onHero" />
            </View>
            {due > 0 ? <DueTag count={due} /> : null}
          </View>
          <View style={styles.tileText}>
            <AppText variant="title" weight="bold" color="onHero" numberOfLines={3} bidi>
              {course.title}
            </AppText>
            <ProgressBar value={total ? read / total : 0} tint={theme.colors.onHero} track="rgba(255, 255, 255, 0.2)" height={4} />
            <AppText variant="caption" color="onHeroMuted" numberOfLines={1}>
              {`${t.common.of(read, total)} ${t.common.chapter}`}
            </AppText>
          </View>
        </CourseCover>
      </PressableScale>
    );
  }

  const questions = catalog.chaptersOf(course.id).reduce((n, c) => n + c.questionIds.length, 0);
  const meta = [
    t.common.chapters(course.chapterIds.length),
    counts && counts.total > 0 ? t.common.cards(counts.total) : null,
    questions > 0 ? t.common.questions(questions) : null,
  ].filter(Boolean);

  return (
    <PressableScale
      onPress={() => openCourse(course.id)}
      pressedScale={0.98}
      accessibilityRole="button"
      accessibilityLabel={course.title}
      style={[shape, styles.fill, { backgroundColor: theme.colors.surface }]}>
      <CourseCover course={course} watermark={roomy ? 148 : 128} style={[styles.cover, roomy && styles.coverRoomy]}>
        <View style={styles.top}>
          <HeroChip label={t.courseKind[course.kind]} glyph={course.kind === 'book' ? 'book-open-page-variant' : 'school'} />
          {due > 0 ? <DueTag count={due} /> : null}
        </View>
        <View>
          <AppText variant="headline" weight="extrabold" color="onHero" numberOfLines={2} bidi>
            {course.title}
          </AppText>
          {course.subtitle ? (
            <AppText variant="label" color="onHeroMuted" numberOfLines={1} bidi>
              {course.subtitle}
            </AppText>
          ) : null}
        </View>
      </CourseCover>
      <View style={styles.body}>
        <View style={styles.progress}>
          <View style={styles.flex}>
            <ProgressBar value={total ? read / total : 0} tint={theme.dark ? art.onDark : art.onLight} />
          </View>
          <AppText variant="caption" weight="semibold" color="textMuted">
            {t.common.of(read, total)}
          </AppText>
        </View>
        <View style={styles.meta}>
          <AppText variant="caption" color="textMuted" style={styles.flex} numberOfLines={1}>
            {meta.join(t.common.sep)}
          </AppText>
          <Icon name="chevron-forward" size={16} color="textFaint" />
        </View>
      </View>
    </PressableScale>
  );
}

/** Dark ink for text on the gold tag. */
const INK = '#2B2006';

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { overflow: 'hidden', borderWidth: 1 },
  fill: { flexGrow: 1 },
  cover: { flexGrow: 1, padding: 18, minHeight: 148, justifyContent: 'space-between', gap: 22 },
  coverRoomy: { padding: 20, minHeight: 176 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  due: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999 },
  dueText: { color: INK },
  body: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 14, gap: 8 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tile: { flex: 1 },
  tileCover: { flex: 1, minHeight: 208, padding: 14, justifyContent: 'space-between', gap: 16 },
  tileCoverRoomy: { minHeight: 236, padding: 16 },
  tileGlyph: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  tileText: { gap: 8 },
});
