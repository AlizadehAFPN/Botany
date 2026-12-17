import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { chapterLabel } from '@/catalog/labels';
import type { Chapter } from '@/catalog/types';
import { useCardCounts } from '@/features/flashcards/hooks';
import { useChapterProgress } from '@/features/reader/hooks';
import { t } from '@/i18n/fa';
import { alpha } from '@/ui/color';
import { AppText, Icon, Pill, PressableScale, Surface, useTheme } from '@/ui';

export interface ChapterTimelineProps {
  chapters: readonly Chapter[];
  now: number;
  /** The course color, as ink for this theme. */
  tint: string;
  /** The chapter to read next: marked on the stem. */
  nextId?: string;
}

/**
 * The chapters of a course (or one part of it) along a stem: each chapter is a
 * node that fills in once it has been read, like a plant growing leaf by leaf.
 */
export function ChapterTimeline({ chapters, now, tint, nextId }: ChapterTimelineProps) {
  const progress = useChapterProgress();
  const isRead = (chapter: Chapter | undefined) => !!chapter && progress.data?.get(chapter.id)?.completedAt != null;
  return (
    <Surface padding={0} style={styles.list}>
      {chapters.map((chapter, i) => (
        <ChapterRow
          key={chapter.id}
          chapter={chapter}
          now={now}
          tint={tint}
          read={isRead(chapter)}
          next={chapter.id === nextId}
          // The stem between two read chapters is filled in.
          above={i === 0 ? null : isRead(chapter) && isRead(chapters[i - 1])}
          below={i === chapters.length - 1 ? null : isRead(chapter) && isRead(chapters[i + 1])}
        />
      ))}
    </Surface>
  );
}

interface ChapterRowProps {
  chapter: Chapter;
  now: number;
  tint: string;
  read: boolean;
  next: boolean;
  /** Whether the stem above/below is filled in; null when there is no stem (first/last chapter). */
  above: boolean | null;
  below: boolean | null;
}

function ChapterRow({ chapter, now, tint, read, next, above, below }: ChapterRowProps) {
  const theme = useTheme();
  const due = useCardCounts([chapter.id], now)?.due ?? 0;
  const meta = [
    chapter.cardIds.length ? t.common.cards(chapter.cardIds.length) : null,
    chapter.questionIds.length ? t.common.questions(chapter.questionIds.length) : null,
  ]
    .filter(Boolean)
    .join(t.common.sep);
  const stem = (filled: boolean | null) => (filled === null ? 'transparent' : filled ? alpha(tint, 0.55) : theme.colors.border);

  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/chapter/[chapterId]', params: { chapterId: chapter.id } })}
      pressedScale={0.985}
      accessibilityRole="button"
      accessibilityLabel={chapter.title}
      accessibilityState={{ checked: read }}
      style={styles.row}>
      <View style={styles.stem}>
        <View style={[styles.stemTop, { backgroundColor: stem(above) }]} />
        {read ? (
          <View style={[styles.node, { backgroundColor: tint, borderColor: tint }]}>
            <Icon name="checkmark" size={14} tint={theme.colors.surface} />
          </View>
        ) : (
          <View style={[styles.node, { backgroundColor: theme.colors.surface, borderColor: next ? tint : theme.colors.borderStrong }]}>
            {next ? <View style={[styles.bud, { backgroundColor: tint }]} /> : null}
          </View>
        )}
        <View style={[styles.stemBottom, { backgroundColor: stem(below) }]} />
      </View>
      <View style={styles.text}>
        <View style={styles.labelRow}>
          <AppText variant="caption" weight="semibold" style={{ color: next || read ? tint : theme.colors.textFaint }}>
            {chapterLabel(chapter)}
          </AppText>
          {next ? <Pill label={t.library.nextUp} tone="accent" size="sm" /> : null}
        </View>
        <AppText weight="semibold" bidi>
          {chapter.title}
        </AppText>
        {meta || due > 0 ? (
          <View style={styles.metaRow}>
            {meta ? (
              <AppText variant="caption" color="textMuted">
                {meta}
              </AppText>
            ) : null}
            {due > 0 ? <Pill label={t.library.due(due)} tone="warning" icon="time" size="sm" /> : null}
          </View>
        ) : null}
      </View>
      <Icon name="chevron-forward" size={16} color="textFaint" />
    </PressableScale>
  );
}

const NODE = 24;

const styles = StyleSheet.create({
  list: { paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  stem: { width: NODE, alignSelf: 'stretch', alignItems: 'center' },
  stemTop: { width: 2, height: 16 },
  stemBottom: { width: 2, flex: 1 },
  node: { width: NODE, height: NODE, borderRadius: NODE / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  bud: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, paddingVertical: 12, gap: 0 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
});
