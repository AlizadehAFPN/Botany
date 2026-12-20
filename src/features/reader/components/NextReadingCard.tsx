import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { chapterLabel } from '@/catalog/labels';
import { useCatalog } from '@/catalog/store';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { t } from '@/i18n/fa';
import { AppText, Icon, IconTile, Surface, useTheme } from '@/ui';

import { useNextReading } from '../hooks';

/**
 * The chapter to read next, one tap away: the one left unfinished, or the first unread one
 * after it. With `courseId` it answers for that course only (the card on a course's page).
 * Shows nothing once everything is read.
 */
export function NextReadingCard({ courseId }: { courseId?: string }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const next = useNextReading(courseId);
  const chapter = next ? catalog.chapter(next.chapterId) : undefined;
  const course = chapter ? catalog.course(chapter.courseId) : undefined;
  if (!next || !chapter || !course) return null;

  const label = t.today.reading[next.kind];
  // On the course's own page its name is already above: the part says more there.
  const where = courseId ? (catalog.partOf(chapter.id)?.title ?? null) : course.title;
  // A chapter that is a part's introduction carries the part's own name as its label: said once.
  const number = chapterLabel(chapter);
  const subtitle = [where, number === where ? null : number].filter(Boolean).join(t.common.sep);
  return (
    <Surface
      padding={14}
      onPress={() => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId: chapter.id } })}
      accessibilityLabel={`${label}: ${chapter.title}`}>
      <View style={styles.row}>
        {courseId ? <IconTile glyph="book-open-page-variant" tone="primary" size={50} /> : <CourseEmblem course={course} size={54} />}
        <View style={styles.flex}>
          <AppText variant="caption" weight="bold" color="primary">
            {label}
          </AppText>
          <AppText weight="bold" numberOfLines={2} bidi>
            {chapter.title}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {subtitle}
          </AppText>
        </View>
        <View style={[styles.go, { backgroundColor: theme.colors.primary }]}>
          <Icon name="arrow-forward" size={18} color="onPrimary" />
        </View>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  go: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
