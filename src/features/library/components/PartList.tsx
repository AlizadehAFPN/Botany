import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { Chapter } from '@/catalog/types';
import { useCardCounts } from '@/features/flashcards/hooks';
import { useChapterProgress } from '@/features/reader/hooks';
import { chaptersToRead } from '@/features/reader/next';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { AppText, Divider, Icon, Pill, PressableScale, Surface, SunDial, useTheme } from '@/ui';

export interface PartListProps {
  courseId: string;
  parts: readonly { title: string | null; chapters: readonly Chapter[] }[];
  now: number;
  /** The course color, as ink for this theme. */
  tint: string;
}

/**
 * The parts of a course, one row each. A row opens the part's own page, where
 * its chapters grow along a stem; the dial around the number fills in as the
 * part's chapters are read.
 */
export function PartList({ courseId, parts, now, tint }: PartListProps) {
  return (
    <Surface padding={0} style={styles.list}>
      {parts.map((part, i) => (
        <View key={part.title ?? i}>
          {i > 0 ? (
            <View style={styles.divider}>
              <Divider />
            </View>
          ) : null}
          <PartRow courseId={courseId} index={i} title={part.title ?? t.library.chaptersHeader} chapters={part.chapters} now={now} tint={tint} />
        </View>
      ))}
    </Surface>
  );
}

interface PartRowProps {
  courseId: string;
  index: number;
  title: string;
  chapters: readonly Chapter[];
  now: number;
  tint: string;
}

function PartRow({ courseId, index, title, chapters, now, tint }: PartRowProps) {
  const theme = useTheme();
  const progress = useChapterProgress();
  const ids = chapters.map((c) => c.id);
  const due = useCardCounts(ids, now)?.due ?? 0;
  // Progress counts the chapters there are to read; a part holding only the glossary has none.
  const toRead = chaptersToRead(ids);
  const read = toRead.filter((id) => progress.data?.get(id)?.completedAt != null).length;
  const total = toRead.length;
  const done = total > 0 && read === total;
  const cards = chapters.reduce((sum, c) => sum + c.cardIds.length, 0);
  const meta = [t.common.chapters(chapters.length), cards > 0 ? t.common.cards(cards) : null].filter(Boolean).join(t.common.sep);

  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/course/[courseId]/part/[partIndex]', params: { courseId, partIndex: String(index) } })}
      pressedScale={0.985}
      accessibilityRole="button"
      accessibilityLabel={`${title}، ${total > 0 ? t.library.chaptersRead(read, total) : meta}`}
      style={styles.row}>
      <SunDial value={total ? read / total : 0} size={48} color={tint} trackColor={theme.colors.border} rays={28} weight={2} length={7}>
        {done ? (
          <Icon name="checkmark" size={18} tint={tint} />
        ) : (
          <AppText weight="extrabold" style={{ color: read > 0 ? tint : theme.colors.textMuted }}>
            {faDigits(index + 1)}
          </AppText>
        )}
      </SunDial>
      <View style={styles.text}>
        <AppText weight="semibold" bidi>
          {title}
        </AppText>
        <View style={styles.metaRow}>
          <AppText variant="caption" color="textMuted">
            {read > 0 ? `${meta}${t.common.sep}${t.common.of(read, total)} ${t.library.read}` : meta}
          </AppText>
          {due > 0 ? <Pill label={t.library.due(due)} tone="warning" icon="time" size="sm" /> : null}
        </View>
      </View>
      <Icon name="chevron-forward" size={16} color="textFaint" />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 4 },
  divider: { marginStart: 78 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  text: { flex: 1, gap: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
});
