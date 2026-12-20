import { useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import type { Course } from '@/catalog/types';
import { useCardCounts, useNewCardsToday } from '@/features/flashcards/hooks';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { alpha, mix } from '@/ui/color';
import { AppText, PressableScale, ProgressBar, smooth, useLayout, useTheme, type GlyphName } from '@/ui';

import { coverSize } from '../bookArt';
import { courseGlyph } from '../courseArt';
import type { Volume } from '../shelf';
import { BookCover } from './BookCover';
import type { BookOpening } from './BookOpening';

export interface BookshelfProps {
  course: Course;
  volumes: readonly Volume[];
  now: number;
  /** Takes a book off the shelf and opens it (see BookOpening). */
  opening: BookOpening;
}

/** The widest an ordinary book stands, on a phone and on a tablet. */
const UNIT_MAX = { compact: 150, roomy: 200 };
/** Books side by side on one board. */
const PER_BOARD = { compact: 2, roomy: 4 };

/**
 * A course's volumes standing on wooden boards, front out: the professor's notes as a spiral
 * notebook, each book as a hardcover, the glossary as a booklet. Under each, how much of it has
 * been read; a gold ribbon hangs from the ones with cards waiting today. A tap takes the book
 * off the shelf and opens it.
 */
export function Bookshelf({ course, volumes, now, opening }: BookshelfProps) {
  const theme = useTheme();
  const layout = useLayout();
  const [width, setWidth] = useState(0);
  const perBoard = Math.min(volumes.length, layout.roomy ? PER_BOARD.roomy : PER_BOARD.compact);
  const boards = Array.from({ length: Math.ceil(volumes.length / perBoard) }, (_, i) => volumes.slice(i * perBoard, (i + 1) * perBoard));
  // As wide as the boards allow, up to a book's natural size: the widest volume (the notes) still fits its place.
  const slot = width > 0 ? (width - 2 * SIDE) / perBoard : 0;
  const unit = Math.floor(Math.min(layout.roomy ? UNIT_MAX.roomy : UNIT_MAX.compact, (slot - 14) / 1.04));
  const glyph = courseGlyph(course);
  const { clay, shadow, sceneShade, heroEdge } = theme.colors;
  const wood = { top: mix(clay, shadow, theme.dark ? 0.62 : 0.3), front: mix(clay, shadow, theme.dark ? 0.76 : 0.52) };

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: layout.gap }}>
      {unit > 0
        ? boards.map((board, i) => {
            const tallest = Math.max(...board.map((volume) => coverSize(volume.kind, unit).height));
            return (
              <View key={i}>
                {/* The back of the shelf: dark glass, so the covers stand clear of the forest. */}
                <View
                  style={[
                    styles.back,
                    smooth,
                    {
                      height: tallest + TOP,
                      borderColor: heroEdge,
                      backgroundColor: alpha(sceneShade, theme.dark ? 0.5 : 0.4),
                      backgroundImage: `linear-gradient(to bottom, ${alpha(sceneShade, 0)} 40%, ${alpha(sceneShade, 0.5)} 100%)`,
                    },
                  ]}>
                  {board.map((volume) => (
                    <View key={volume.id} style={styles.slot}>
                      <ShelfBook volume={volume} glyph={glyph} unit={unit} now={now} opening={opening} />
                    </View>
                  ))}
                </View>
                {/* The board: its top, lit from above, and its front edge. */}
                <View style={[styles.boardTop, { backgroundColor: wood.top, backgroundImage: `linear-gradient(to bottom, ${alpha('#FFFFFF', 0.22)}, ${alpha('#FFFFFF', 0)})` }]} />
                <View style={[styles.boardFront, { backgroundColor: wood.front }]} />
                <View style={styles.labels}>
                  {board.map((volume) => (
                    <View key={volume.id} style={styles.slot}>
                      <ShelfLabel volume={volume} width={Math.min(slot - 12, unit * 1.04)} />
                    </View>
                  ))}
                </View>
              </View>
            );
          })
        : null}
    </View>
  );
}

interface ShelfBookProps {
  volume: Volume;
  glyph: GlyphName;
  unit: number;
  now: number;
  opening: BookOpening;
}

function ShelfBook({ volume, glyph, unit, now, opening }: ShelfBookProps) {
  const node = useRef<HostInstance>(null);
  const counts = useCardCounts(volume.chapterIds, now);
  const fresh = useNewCardsToday(volume.chapterIds, now) ?? 0;
  const waiting = (counts?.due ?? 0) + fresh;
  const size = coverSize(volume.kind, unit);
  const away = opening.awayId === volume.id;
  return (
    <PressableScale
      onPress={() => opening.open(volume, glyph, node.current, waiting)}
      pressedScale={0.96}
      accessibilityRole="button"
      accessibilityLabel={volume.title}
      accessibilityHint={waiting > 0 ? t.shelf.waiting(waiting) : t.shelf.openHint}>
      <View
        ref={(view) => {
          node.current = view;
          opening.place(volume.id, view);
        }}
        collapsable={false}
        style={[styles.standing, { borderRadius: size.width * 0.03, opacity: away ? 0 : 1 }]}>
        <BookCover book={volume} glyph={glyph} width={size.width} height={size.height} ribbon={waiting} />
      </View>
    </PressableScale>
  );
}

/** Under the board, below its book: how much of it has been read. */
function ShelfLabel({ volume, width }: { volume: Volume; width: number }) {
  const theme = useTheme();
  const progress = useChapterProgress();
  const toRead = chaptersToRead(volume.chapterIds);
  const read = toRead.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  // The glossary is looked things up in, not read through: it says how many cards it holds instead.
  const cards = volume.kind === 'glossary' || toRead.length === 0;
  return (
    <View style={[styles.label, { width }]}>
      <AppText variant="caption" weight="semibold" color="textMuted" adaptive align="center" numberOfLines={1}>
        {cards ? t.shelf.kind[volume.kind] : t.shelf.read(read, toRead.length)}
      </AppText>
      {cards ? null : <ProgressBar value={toRead.length ? read / toRead.length : 0} tint={theme.colors.onSceneAccent} track={theme.colors.sceneTrack} height={4} />}
    </View>
  );
}

/** A book standing on the board throws its shadow down and to the side (the book taken off it keeps it at first). */
export const SHELF_BOOK_SHADOW = '-5px 3px 12px rgba(0, 10, 5, 0.42), 0 1px 2px rgba(0, 10, 5, 0.4)';

/** Room above the tallest book, and at each end of a board. */
const TOP = 26;
const SIDE = 10;

const styles = StyleSheet.create({
  back: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: SIDE,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  slot: { flex: 1, alignItems: 'center' },
  standing: { boxShadow: SHELF_BOOK_SHADOW },
  boardTop: { height: 9, marginHorizontal: -5, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  boardFront: { height: 7, marginHorizontal: -5, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, boxShadow: '0 10px 18px rgba(0, 10, 5, 0.42)' },
  labels: { flexDirection: 'row', paddingHorizontal: SIDE, paddingTop: 10 },
  label: { gap: 5 },
});
