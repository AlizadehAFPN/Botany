import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import { AppText, Glyph, useTheme, type GlyphName } from '@/ui';

import type { GrowthCounts } from '../growth';

/**
 * How far a set of cards has grown, as one bar in three parts (learned, being
 * learned, never seen) with the three numbers under it.
 */
export function GrowthBar({ counts, tint }: { counts: GrowthCounts; tint?: string }) {
  const theme = useTheme();
  const stages: { key: string; glyph: GlyphName; label: string; value: number; color: string }[] = [
    { key: 'grown', glyph: 'tree', label: t.growth.grown, value: counts.grown, color: tint ?? theme.colors.primary },
    { key: 'sprout', glyph: 'sprout', label: t.growth.sprout, value: counts.sprout, color: theme.colors.accentBright },
    { key: 'seed', glyph: 'seed', label: t.growth.seed, value: counts.seed, color: theme.colors.borderStrong },
  ];
  return (
    <View style={styles.wrap}>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: counts.total, now: counts.grown }}
        style={[styles.bar, { backgroundColor: theme.colors.surfaceMuted }]}>
        {stages.map((stage) =>
          stage.value > 0 ? <View key={stage.key} style={[styles.part, { flex: stage.value, backgroundColor: stage.color }]} /> : null,
        )}
      </View>
      <View style={styles.legend}>
        {stages.map((stage) => (
          <View key={stage.key} style={styles.stage}>
            <View style={styles.stageValue}>
              <Glyph name={stage.glyph} size={17} tint={stage.key === 'seed' ? theme.colors.textFaint : stage.color} />
              <AppText variant="title" weight="extrabold">
                {faDigits(stage.value)}
              </AppText>
            </View>
            <AppText variant="caption" color="textMuted" numberOfLines={1}>
              {stage.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  part: { minWidth: 5, borderRadius: 2 },
  legend: { flexDirection: 'row', gap: 8 },
  stage: { flex: 1, gap: 0 },
  stageValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
