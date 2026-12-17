import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { useLastOpenedChapter } from '@/features/reader/hooks';
import { t } from '@/i18n/fa';
import { AppText, Icon, Surface, useTheme } from '@/ui';

/** The chapter opened last, one tap away. */
export function ContinueReading() {
  const theme = useTheme();
  const chapterId = useLastOpenedChapter();
  const chapter = chapterId ? catalog.chapter(chapterId) : undefined;
  const course = chapter ? catalog.course(chapter.courseId) : undefined;
  if (!chapter || !course) return null;
  return (
    <Surface
      padding={14}
      onPress={() => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId: chapter.id } })}
      accessibilityLabel={`${t.today.continueReading}: ${chapter.title}`}>
      <View style={styles.row}>
        <CourseEmblem course={course} size={54} />
        <View style={styles.flex}>
          <AppText variant="caption" weight="bold" color="primary">
            {t.today.continueReading}
          </AppText>
          <AppText weight="bold" numberOfLines={2} bidi>
            {chapter.title}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {`${course.title}${t.common.sep}${chapterLabel(chapter)}`}
          </AppText>
        </View>
        <View style={[styles.go, { backgroundColor: theme.colors.surfaceMuted }]}>
          <Icon name="arrow-forward" size={17} color="primary" />
        </View>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  go: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
