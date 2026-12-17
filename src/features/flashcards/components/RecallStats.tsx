import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n/fa';
import { faPercent } from '@/lib/format';
import { AppText, Glyph, useTheme, type GlyphName } from '@/ui';

import type { RecallEstimate } from '../recall';

/**
 * How much of a set of cards would be remembered right now: the average over the
 * cards already seen ("recall") and over all of them ("readiness"). Shows nothing
 * until a card has been reviewed.
 */
export function RecallStats({ estimate, tint }: { estimate: RecallEstimate; tint?: string }) {
  const theme = useTheme();
  if (estimate.seenAverage === null) return null;
  const stats: { key: string; glyph: GlyphName; label: string; hint: string; value: number }[] = [
    { key: 'recall', glyph: 'brain', label: t.recall.recall, hint: t.recall.recallHint, value: estimate.seenAverage },
    { key: 'readiness', glyph: 'target', label: t.recall.readiness, hint: t.recall.readinessHint, value: estimate.overall },
  ];
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {stats.map((stat) => (
          <View
            key={stat.key}
            accessible
            accessibilityLabel={`${stat.label} ${faPercent(stat.value)}، ${stat.hint}`}
            style={styles.stat}>
            <View style={styles.value}>
              <Glyph name={stat.glyph} size={17} tint={tint ?? theme.colors.primary} />
              <AppText variant="title" weight="extrabold">
                {faPercent(stat.value)}
              </AppText>
              <AppText variant="label" weight="bold" color="textMuted">
                {stat.label}
              </AppText>
            </View>
            <AppText variant="caption" color="textMuted" numberOfLines={1}>
              {stat.hint}
            </AppText>
          </View>
        ))}
      </View>
      <AppText variant="caption" color="textFaint">
        {t.recall.explain}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1 },
  value: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
