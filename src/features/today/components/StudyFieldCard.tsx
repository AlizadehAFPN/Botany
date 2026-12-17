import { StyleSheet, View } from 'react-native';

import { useStudyField } from '@/features/stats/hooks';
import { t } from '@/i18n/fa';
import { mix } from '@/ui/color';
import { AppText, IconTile, Surface, useTheme } from '@/ui';

/** Weeks shown on a phone, and the most a wide card shows. */
const WEEKS = 16;
const MOST_WEEKS = 26;
/** A wider card shows more weeks instead of larger plots: about this many points to a plot. */
const PLOT = 21;

/**
 * The study field: the last weeks seen from above, one plot per day, greener the
 * more was reviewed that day. Weeks run Saturday to Friday, the newest last.
 * `width` is the width the card gets, which decides how many weeks fit.
 */
export function StudyFieldCard({ now, width }: { now: number; width: number }) {
  const theme = useTheme();
  const room = width - 2 * theme.spacing.lg - DAYS_WIDTH;
  const weeks = Math.min(MOST_WEEKS, Math.max(WEEKS, Math.floor(room / (PLOT + GAP))));
  const field = useStudyField(now, weeks);
  const { surfaceMuted, primarySoft, primary, accentBright, border } = theme.colors;
  const shades = [surfaceMuted, mix(primarySoft, primary, 0.2), mix(primarySoft, primary, 0.45), mix(primarySoft, primary, 0.72), primary];

  return (
    <Surface style={styles.card}>
      <View style={styles.header}>
        <IconTile glyph="land-plots" tone="primary" size={40} />
        <View style={styles.flex}>
          <AppText variant="title" weight="bold">
            {t.today.field}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {field && field.activeDays > 0 ? t.today.fieldSummary(field.activeDays, weeks) : t.today.fieldEmpty}
          </AppText>
        </View>
      </View>

      <View style={styles.grid}>
        <View style={styles.days}>
          {t.today.weekdays.map((day, i) => (
            <View key={day} style={styles.day}>
              {i % 2 === 0 ? (
                <AppText color="textFaint" style={styles.dayText}>
                  {day}
                </AppText>
              ) : null}
            </View>
          ))}
        </View>
        {(field?.weeks ?? EMPTY.slice(0, weeks)).map((week, w) => (
          <View key={w} style={styles.week}>
            {week.map((plot, d) => (
              <View
                key={d}
                style={[
                  styles.plot,
                  plot.future
                    ? { borderWidth: 1, borderColor: border }
                    : { backgroundColor: shades[plot.level] },
                  plot.today && { borderWidth: 2, borderColor: accentBright },
                ]}
              />
            ))}
          </View>
        ))}
      </View>

      <View style={styles.footer}>
        <AppText variant="caption" color="textFaint" style={styles.flex}>
          {t.today.fieldHint}
        </AppText>
        <View style={styles.legend}>
          <AppText variant="caption" color="textFaint">
            {t.today.less}
          </AppText>
          {shades.map((shade) => (
            <View key={shade} style={[styles.swatch, { backgroundColor: shade }]} />
          ))}
          <AppText variant="caption" color="textFaint">
            {t.today.more}
          </AppText>
        </View>
      </View>
    </Surface>
  );
}

/** Shown while the data loads, so the card does not jump. */
const EMPTY = Array.from({ length: MOST_WEEKS }, () =>
  Array.from({ length: 7 }, () => ({ level: 0 as const, today: false, future: false })),
);

const GAP = 4;
const DAYS_WIDTH = 14 + GAP;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grid: { flexDirection: 'row', gap: GAP },
  days: { gap: GAP, width: 14 },
  day: { flex: 1, justifyContent: 'center' },
  dayText: { fontSize: 10.5, lineHeight: 15 },
  week: { flex: 1, gap: GAP },
  plot: { aspectRatio: 1, borderRadius: 4.5, borderCurve: 'continuous' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 11, height: 11, borderRadius: 3 },
});
