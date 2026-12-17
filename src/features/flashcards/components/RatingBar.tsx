import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n/fa';
import { alpha } from '@/ui/color';
import { AppText, PressableScale, smooth, useTheme, type ColorName } from '@/ui';

import { nextReviewLabel } from '../labels';
import { RATINGS, type CardSchedule, type Rating } from '../scheduler';

export const RATING_COLORS: Record<Rating, { fg: ColorName; bg: ColorName }> = {
  1: { fg: 'danger', bg: 'dangerSoft' },
  2: { fg: 'warning', bg: 'warningSoft' },
  3: { fg: 'success', bg: 'successSoft' },
  4: { fg: 'info', bg: 'infoSoft' },
};

export interface RatingBarProps {
  /** The schedule each rating would give, to show "همین جلسه"، "فردا"، "۳ روز"… Omitted in free practice. */
  preview?: Record<Rating, CardSchedule>;
  now?: number;
  /** Shown instead of the next-review times (free practice). */
  hint?: string;
  onRate: (rating: Rating) => void;
}

/** The four self-assessment buttons shown after the answer is revealed. */
export function RatingBar({ preview, now = 0, hint, onRate }: RatingBarProps) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      <AppText variant="caption" weight="medium" color="textMuted" align="center" adaptive>
        {hint ?? t.review.howWell}
      </AppText>
      <View style={styles.row}>
        {RATINGS.map((rating) => {
          const c = RATING_COLORS[rating];
          const fg = theme.colors[c.fg];
          const when = preview ? nextReviewLabel(preview[rating], now) : null;
          return (
            <PressableScale
              key={rating}
              onPress={() => onRate(rating)}
              pressedScale={0.94}
              accessibilityRole="button"
              accessibilityLabel={when ? `${t.review.ratings[rating]}، ${when}` : t.review.ratings[rating]}
              style={[
                styles.button,
                smooth,
                { backgroundColor: theme.colors[c.bg], borderColor: alpha(fg, theme.dark ? 0.3 : 0.2), borderRadius: theme.radius.lg },
              ]}>
              <AppText variant="body" weight="bold" color={c.fg} numberOfLines={1}>
                {t.review.ratings[rating]}
              </AppText>
              {when ? (
                <AppText variant="caption" color={c.fg} numberOfLines={1} adjustsFontSizeToFit style={styles.when}>
                  {when}
                </AppText>
              ) : null}
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 64, paddingVertical: 8, paddingHorizontal: 4, borderWidth: 1 },
  when: { opacity: 0.85 },
});
