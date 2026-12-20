import { StyleSheet, View, type HostInstance } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { useCatalog } from '@/catalog/store';
import type { Course } from '@/catalog/types';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { AppText, Pill, ProgressBar, scaled, useLayout, useTheme, type Layout } from '@/ui';

import { coverSize } from '../bookArt';
import { scene, useInFlight } from '../bookFlight';
import { courseGlyph } from '../courseArt';
import type { Volume } from '../shelf';
import { BookCover } from './BookCover';

/** How large a volume's cover is at the top of its own page. */
export function headerCoverSize(volume: Volume, layout: Layout): { width: number; height: number } {
  return coverSize(volume.kind, scaled(layout, 92));
}

/** How the cover throws its shadow there: the book flown to its place lands with the same one. */
export const HEADER_COVER_SHADOW = '-4px 4px 14px rgba(0, 10, 5, 0.45)';

export interface BookHeaderProps {
  course: Course;
  volume: Volume;
  /** Receives the cover's view, and is told when it is laid out: where the book taken off the shelf lands (BookOpening). */
  place?: (node: HostInstance | null) => void;
  onPlaced?: () => void;
}

/**
 * The top of a volume's page: the volume itself, as it stood on the shelf, beside its name and
 * how far it has been read. While its book is being carried here from the shelf, the cover is
 * the flown book's to draw until it lands, and the name comes out from behind it.
 */
export function BookHeader({ course, volume, place, onPlaced }: BookHeaderProps) {
  const catalog = useCatalog();
  const theme = useTheme();
  const layout = useLayout();
  const progress = useChapterProgress();
  const inFlight = useInFlight(volume.id);
  const size = headerCoverSize(volume, layout);
  const cards = catalog.cardsIn(volume.chapterIds).length;
  const toRead = chaptersToRead(volume.chapterIds);
  const read = toRead.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  const meta = [toRead.length > 0 ? t.shelf.read(read, toRead.length) : null, cards > 0 ? t.common.cards(cards) : null]
    .filter(Boolean)
    .join(t.common.sep);

  const coverStyle = useAnimatedStyle(() => ({ opacity: inFlight ? 1 - scene.aloft.value : 1 }));
  const titlesStyle = useAnimatedStyle(() => {
    const shown = inFlight ? scene.titles.value : 1;
    return { opacity: shown, transform: [{ translateX: (1 - shown) * 16 }] };
  });

  return (
    <View style={styles.header}>
      <Animated.View
        ref={place}
        collapsable={false}
        onLayout={onPlaced}
        style={[styles.cover, { borderRadius: size.width * 0.03 }, coverStyle]}>
        <BookCover book={volume} glyph={courseGlyph(course)} width={size.width} height={size.height} mini />
      </Animated.View>
      <Animated.View style={[styles.titles, titlesStyle]}>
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
        {toRead.length > 0 ? (
          <View style={styles.progress}>
            <ProgressBar value={read / toRead.length} tint={theme.colors.onSceneAccent} track={theme.colors.sceneTrack} height={5} />
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  cover: { boxShadow: HEADER_COVER_SHADOW },
  titles: { flex: 1, gap: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 2 },
  progress: { marginTop: 6 },
});
