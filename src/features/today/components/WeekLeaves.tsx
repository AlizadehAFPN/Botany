import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useStreak, useStudyField } from '@/features/stats/hooks';
import { t } from '@/i18n/fa';
import { mix } from '@/ui/color';
import { AppText, Icon, PressableScale, useTheme } from '@/ui';

/**
 * The foot of the day's sheet: this week, a leaf a day from Saturday to Friday, greener the
 * more was reviewed, and the days studied in a row. A tap opens the progress tab, where the
 * rest of the history is.
 */
export function WeekLeaves({ now }: { now: number }) {
  const theme = useTheme();
  const streak = useStreak(now) ?? 0;
  const week = useStudyField(now, 1)?.weeks[0];
  const { surfaceMuted, primarySoft, primary, accentBright, border, textMuted, textFaint } = theme.colors;
  const shades = [surfaceMuted, mix(primarySoft, primary, 0.25), mix(primarySoft, primary, 0.5), mix(primarySoft, primary, 0.75), primary];
  const title = streak > 0 ? t.today.streakDays(streak) : t.today.streakNone;
  return (
    <PressableScale onPress={() => router.navigate('/progress')} pressedScale={0.985} accessibilityRole="button" accessibilityLabel={`${t.today.week}، ${title}`} style={styles.row}>
      <View style={styles.days}>
        {t.today.weekdays.map((day, i) => {
          const plot = week?.[i];
          return (
            <View key={day} style={styles.day}>
              <View
                style={[
                  styles.leaf,
                  plot?.future ? { borderWidth: 1, borderColor: border } : { backgroundColor: shades[plot?.level ?? 0] },
                  plot?.today && { borderWidth: 2, borderColor: accentBright },
                ]}
              />
              <AppText variant="caption" weight={plot?.today ? 'bold' : 'regular'} style={{ color: plot?.today ? textMuted : textFaint }}>
                {day}
              </AppText>
            </View>
          );
        })}
      </View>
      <View style={styles.streak}>
        <Icon name="flame" size={15} color={streak > 0 ? 'accent' : 'textFaint'} />
        <AppText variant="caption" weight="bold" color={streak > 0 ? 'accent' : 'textMuted'}>
          {title}
        </AppText>
        <Icon name="chevron-forward" size={14} color="textFaint" />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  days: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', maxWidth: 300 },
  day: { alignItems: 'center', gap: 2 },
  leaf: { width: 20, height: 20, borderTopStartRadius: 14, borderBottomEndRadius: 14, borderTopEndRadius: 3, borderBottomStartRadius: 3 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
