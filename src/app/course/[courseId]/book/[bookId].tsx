import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { encodeScope } from '@/catalog/scope';
import { useCatalog } from '@/catalog/store';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { useAskFocus } from '@/features/ask/focus';
import { bookArt, coverSize } from '@/features/library/bookArt';
import { BookCover } from '@/features/library/components/BookCover';
import { BookStudy } from '@/features/library/components/BookStudy';
import { ChapterTimeline } from '@/features/library/components/ChapterTimeline';
import { GrowthCard } from '@/features/library/components/GrowthCard';
import { VolumeReadingCard } from '@/features/library/components/VolumeReadingCard';
import { courseGlyph } from '@/features/library/courseArt';
import { volumeOf, volumeParts, volumeReading, volumeScope, type Volume } from '@/features/library/shelf';
import { MockExamCard } from '@/features/quiz/components/MockExamCard';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { AppText, EmptyState, Pill, ProgressBar, scaled, Screen, SectionHeader, Sheet, useLayout, useTheme } from '@/ui';

/**
 * A volume opened: the professor's notes, a book or the glossary, with what belongs to it
 * alone. Its cover and name above; on its paper, its own review and learning, the chapter to
 * read next in it, and its contents part by part with what has been read.
 */
export default function BookScreen() {
  const catalog = useCatalog();
  const { courseId, bookId } = useLocalSearchParams<{ courseId: string; bookId: string }>();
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
  const read = toRead.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  const reading = progress.data ? volumeReading(volume, progress.data) : undefined;
  const nextChapter = reading ? catalog.chapter(reading.chapterId) : undefined;

  return (
    <Screen bottomInset width="reading">
      <Stack.Screen options={{ title: volume.whole ? '' : course.title }} />
      <Header course={course} volume={volume} read={read} toRead={toRead.length} />
      <Sheet>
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
      </Sheet>
    </Screen>
  );
}

/** The volume itself, as it stood on the shelf, beside its name and how far it has been read. */
function Header({ course, volume, read, toRead }: { course: Course; volume: Volume; read: number; toRead: number }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const layout = useLayout();
  const size = coverSize(volume.kind, scaled(layout, 92));
  const cards = catalog.cardsIn(volume.chapterIds).length;
  const meta = [toRead > 0 ? t.shelf.read(read, toRead) : null, cards > 0 ? t.common.cards(cards) : null].filter(Boolean).join(t.common.sep);
  return (
    <View style={styles.header}>
      <View style={[styles.cover, { borderRadius: size.width * 0.03 }]}>
        <BookCover book={volume} glyph={courseGlyph(course)} width={size.width} height={size.height} mini />
      </View>
      <View style={styles.titles}>
        <View style={styles.pills}>
          <Pill label={t.shelf.kind[volume.kind]} tone="primary" size="sm" />
          {volume.kind === 'jozve' ? <Pill label={t.book.mainSource} tone="accent" icon="star" size="sm" /> : null}
        </View>
        <AppText variant="headline" weight="extrabold" adaptive bidi accessibilityRole="header">
          {volume.title}
        </AppText>
        {volume.subtitle || volume.author ? (
          <AppText variant="label" color="textMuted" adaptive bidi numberOfLines={2}>
            {[volume.subtitle, volume.author].filter(Boolean).join(t.common.sep)}
          </AppText>
        ) : null}
        <AppText variant="caption" weight="medium" color="textMuted" adaptive>
          {meta}
        </AppText>
        {toRead > 0 ? (
          <View style={styles.progress}>
            <ProgressBar value={read / toRead} tint={theme.colors.onSceneAccent} track={theme.colors.sceneTrack} height={5} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  cover: { boxShadow: '-4px 4px 14px rgba(0, 10, 5, 0.45)' },
  titles: { flex: 1, gap: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 2 },
  progress: { marginTop: 6 },
  section: { gap: 10 },
});
