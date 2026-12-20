import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useStreak, useStudyField } from '@/features/stats/hooks';
import { t } from '@/i18n/fa';
import { mix } from '@/ui/color';
import { AppText, Icon, IconTile, Surface, useTheme } from '@/ui';

/**
 * This week at a glance: the days studied in a row, and one plot per day from Saturday to
 * Friday, greener the more was reviewed. The whole card opens the progress tab, where the
 * rest of the history is.
 */
export function WeekStrip({ now }: { now: number }) {
  const theme = useTheme();
  const streak = useStreak(now) ?? 0;
  const field = useStudyField(now, 1);
  const week = field?.weeks[0];
  const { surfaceMuted, primarySoft, primary, accentBright, border, onPrimary, textMuted, textFaint } = theme.colors;
  const shades = [surfaceMuted, mix(primarySoft, primary, 0.2), mix(primarySoft, primary, 0.45), mix(primarySoft, primary, 0.72), primary];
  const title = streak > 0 ? t.today.streakDays(streak) : t.today.streakNone;
  const summary = field && field.activeDays > 0 ? t.today.weekSummary(field.activeDays) : t.today.weekEmpty;

  return (
    <Surface padding={14} onPress={() => router.navigate('/progress')} accessibilityLabel={`${title}، ${summary}`} style={styles.card}>
      <View style={styles.head}>
        <IconTile icon="flame" tone={streak > 0 ? 'accent' : 'neutral'} size={40} />
        <View style={styles.flex}>
          <AppText weight="bold">{title}</AppText>
          <AppText variant="caption" color="textMuted">
            {summary}
          </AppText>
        </View>
        <Icon name="chevron-forward" size={17} color="textFaint" />
      </View>
      <View style={styles.days}>
        {t.today.weekdays.map((day, i) => {
          const plot = week?.[i];
          const level = plot?.level ?? 0;
          return (
            <View
              key={day}
              style={[
                styles.day,
                plot?.future ? { borderWidth: 1, borderColor: border } : { backgroundColor: shades[level] },
                plot?.today && { borderWidth: 2, borderColor: accentBright },
              ]}>
              <AppText variant="caption" weight="semibold" style={{ color: plot?.future ? textFaint : level >= 3 ? onPrimary : textMuted }}>
                {day}
              </AppText>
            </View>
          );
        })}
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, height: 34, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});
