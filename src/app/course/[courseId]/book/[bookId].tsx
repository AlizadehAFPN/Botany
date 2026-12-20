import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { encodeScope } from '@/catalog/scope';
import { useCatalog } from '@/catalog/store';
import { useNow } from '@/db/queries';
import { useAskFocus } from '@/features/ask/focus';
import { bookArt } from '@/features/library/bookArt';
import { BookHeader } from '@/features/library/components/BookHeader';
import { BookSheet } from '@/features/library/components/BookOpening';
import { BookStudy } from '@/features/library/components/BookStudy';
import { ChapterTimeline } from '@/features/library/components/ChapterTimeline';
import { GrowthCard } from '@/features/library/components/GrowthCard';
import { VolumeReadingCard } from '@/features/library/components/VolumeReadingCard';
import { volumeOf, volumeParts, volumeReading, volumeScope } from '@/features/library/shelf';
import { MockExamCard } from '@/features/quiz/components/MockExamCard';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { AppText, EmptyState, Screen, SectionHeader, useTheme } from '@/ui';

/**
 * A volume opened: the professor's notes, a book or the glossary, with what belongs to it
 * alone. Its cover and name above; on its paper, its own review and learning, the chapter to
 * read next in it, and its contents part by part with what has been read.
 */
export default function BookScreen() {
  const catalog = useCatalog();
  const { courseId, bookId } = useLocalSearchParams<{
    courseId: string;
    bookId: string;
  }>();
  const course = catalog.course(courseId);
  const volume = course ? volumeOf(catalog, course.id, bookId) : undefined;
  const now = useNow();
  const theme = useTheme();
  const progress = useChapterProgress();
  useAskFocus(course ? { kind: 'course', courseId: course.id } : null);

  if (!course || !volume) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
      </Screen>
    );
  }

  const art = bookArt(volume, course.id);
  const tint = theme.dark ? art.onDark : art.onLight;
  const parts = volumeParts(catalog, volume);
  const toRead = chaptersToRead(volume.chapterIds);
  const reading = progress.data ? volumeReading(volume, progress.data) : undefined;
  const nextChapter = reading ? catalog.chapter(reading.chapterId) : undefined;

  return (
    <Screen bottomInset width="reading">
      <Stack.Screen options={{ title: volume.whole ? '' : course.title }} />
      <BookHeader course={course} volume={volume} />
      <BookSheet volumeId={volume.id}>
        <BookStudy volume={volume} now={now} />
        {reading && nextChapter ? (
          <VolumeReadingCard chapter={nextChapter} kind={reading.kind} />
        ) : reading === null && toRead.length > 0 ? (
          <AppText variant="caption" color="textMuted" align="center">
            {t.book.allRead}
          </AppText>
        ) : null}
        {/* The exam is the professor's, so its mock is made from the professor's notes; reading comes first. */}
        {features.exams && volume.kind === 'jozve' ? (
          <MockExamCard chapterIds={volume.chapterIds} scope={encodeScope(volumeScope(volume))} title={volume.title} />
        ) : null}
        {parts.map((part, i) => (
          <View key={part.title ?? i} style={styles.section}>
            <SectionHeader
              title={part.title ?? t.book.contents}
              subtitle={part.title && parts.length > 1 ? t.library.partNumber(i + 1, parts.length) : undefined}
            />
            <ChapterTimeline chapters={part.chapters} now={now} tint={tint} nextId={reading?.chapterId} />
          </View>
        ))}
        <GrowthCard chapterIds={volume.chapterIds} now={now} tint={tint} />
      </BookSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
});
