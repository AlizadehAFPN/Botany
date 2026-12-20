import { StyleSheet } from 'react-native';

import { GrowthBar } from '@/features/flashcards/components/GrowthBar';
import { RecallStats } from '@/features/flashcards/components/RecallStats';
import { useGrowth, useRecall } from '@/features/flashcards/hooks';
import { t } from '@/i18n/fa';
import { AppText, Divider, Surface } from '@/ui';

/** How far the cards of some chapters (a course, one of its volumes) have grown, and how well they would be recalled now. */
export function GrowthCard({ chapterIds, now, tint }: { chapterIds: readonly string[]; now: number; tint: string }) {
  const growth = useGrowth(chapterIds);
  const recall = useRecall(chapterIds, now);
  if (!growth || growth.total === 0) return null;
  return (
    <Surface style={styles.card}>
      <AppText weight="bold">{t.growth.title}</AppText>
      <GrowthBar counts={growth} tint={tint} />
      {recall && recall.seenAverage !== null ? (
        <>
          <Divider />
          <RecallStats estimate={recall} tint={tint} />
        </>
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
});
